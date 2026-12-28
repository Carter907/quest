import type { DictationClient } from '@qst/ui/stores/dictationStore';
import { loadDictationStatus, transcribe } from './api';

/** What Whisper expects. */
const SAMPLE_RATE = 16000;
const LEVEL_INTERVAL_MS = 60;

/** Why the microphone won't start, by the name of the browser's error. */
const PROBLEMS: Record<string, string> = {
  NotAllowedError:
    "The browser isn't allowed to use the microphone. Allow it in this page's site settings, then try again.",
  NotFoundError: 'No microphone was found.',
  NotReadableError: "The microphone won't start. Another app may be using it."
};

/** Makes a 16-bit WAV file from one channel of sound. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const file = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(file);
  const text = (offset: number, value: string) =>
    [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, file.byteLength - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); // size of the format section
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // channels
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per sample
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    const limited = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(limited * 32767), true);
  });
  return file;
}

/** Turns the browser's own recording format into a WAV file for Whisper. */
async function toWav(recording: Blob): Promise<ArrayBuffer> {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  let sound: AudioBuffer;
  try {
    sound = await context.decodeAudioData(await recording.arrayBuffer()); // also changes the sample rate
  } catch {
    throw new Error("The recording can't be read. Try again, and speak for a little longer.");
  }
  // The browser is asked for a single channel. If it gives more, each holds the same voice.
  return encodeWav(sound.getChannelData(0), SAMPLE_RATE);
}

/** One use of the microphone. */
class Recording {
  private readonly recorder: MediaRecorder;
  private readonly context = new AudioContext();
  private readonly timer: ReturnType<typeof setInterval>;
  private readonly parts: Blob[] = [];
  /** Also finishes if the microphone is unplugged, with what was recorded until then. */
  private readonly stopped: Promise<void>;

  constructor(
    private readonly stream: MediaStream,
    onLevel: (level: number) => void
  ) {
    this.recorder = new MediaRecorder(stream);
    this.recorder.ondataavailable = ({ data }) => this.parts.push(data);
    this.stopped = new Promise((resolve) => {
      this.recorder.onstop = () => resolve();
    });

    const analyser = this.context.createAnalyser();
    this.context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    this.timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      onLevel(Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length));
    }, LEVEL_INTERVAL_MS);
    this.recorder.start();
  }

  async finish(): Promise<Blob> {
    if (this.recorder.state !== 'inactive') this.recorder.stop();
    await this.stopped;
    this.release();
    return new Blob(this.parts, { type: this.recorder.mimeType });
  }

  release() {
    clearInterval(this.timer);
    this.stream.getTracks().forEach((track) => track.stop());
    if (this.context.state !== 'closed') void this.context.close();
  }
}

/** Records with the browser's microphone, and has `quest serve` run Whisper on the result. */
export class BrowserDictation implements DictationClient {
  private recording: Recording | null = null;
  /** Replaced for each recording, and aborted when that recording is no longer wanted. */
  private wanted = new AbortController();
  private readonly listeners = new Set<(level: number) => void>();

  getStatus = loadDictationStatus;

  async start(): Promise<void> {
    this.giveUp(); // before anything waits, so only the newest start can finish
    const { signal } = (this.wanted = new AbortController());
    // Browsers leave this out for pages that aren't on this computer or HTTPS.
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error("This browser can't record sound here.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    } catch (err) {
      const { name, message } = err as DOMException;
      throw new Error(PROBLEMS[name] ?? message);
    }
    try {
      signal.throwIfAborted(); // the user moved on before allowing the microphone
      this.recording = new Recording(stream, (level) => this.listeners.forEach((listen) => listen(level)));
    } catch (err) {
      stream.getTracks().forEach((track) => track.stop());
      throw err;
    }
  }

  async stopAndTranscribe(): Promise<{ text: string }> {
    const { recording } = this;
    if (!recording) throw new Error('Nothing is being recorded.');
    const { signal } = this.wanted;
    this.recording = null;
    const wav = await toWav(await recording.finish());
    signal.throwIfAborted();
    return transcribe(wav, signal);
  }

  async cancel(): Promise<void> {
    this.giveUp();
  }

  private giveUp() {
    this.wanted.abort();
    this.recording?.release();
    this.recording = null;
  }

  onMicLevel(listener: (level: number) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Shared by the whole page, which has one microphone. */
export const dictation = new BrowserDictation();
