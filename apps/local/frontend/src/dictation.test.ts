import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserDictation, encodeWav } from './dictation';

const ascii = (file: ArrayBuffer, from: number, to: number) =>
  String.fromCharCode(...new Uint8Array(file.slice(from, to)));

describe('encodeWav', () => {
  it('writes one 16-bit channel, and limits loud sound', () => {
    const file = encodeWav(new Float32Array([0, 0.5, -1, 3]), 16000);
    const view = new DataView(file);
    expect([ascii(file, 0, 4), ascii(file, 8, 16), ascii(file, 36, 40)]).toEqual(['RIFF', 'WAVEfmt ', 'data']);
    expect([view.getUint32(4, true), view.getUint32(40, true)]).toEqual([file.byteLength - 8, 8]);
    expect([view.getUint16(20, true), view.getUint16(22, true), view.getUint16(34, true)]).toEqual([1, 1, 16]);
    expect([view.getUint32(24, true), view.getUint32(28, true)]).toEqual([16000, 32000]);
    expect([0, 2, 4, 6].map((at) => view.getInt16(44 + at, true))).toEqual([0, 16384, -32767, 32767]);
  });
});

describe('BrowserDictation', () => {
  const requests: RequestInit[] = [];
  let microphones: { stop: ReturnType<typeof vi.fn> }[];
  let getUserMedia: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    requests.length = 0;
    microphones = [];
    getUserMedia = vi.fn(async () => {
      const track = { stop: vi.fn() };
      microphones.push(track);
      return { getTracks: () => [track] };
    });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal(
      'MediaRecorder',
      class {
        state = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable = (_: { data: Blob }) => {};
        onstop = () => {};
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          queueMicrotask(() => {
            this.ondataavailable({ data: new Blob(['sound']) });
            this.onstop();
          });
        }
      }
    );
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running';
        createAnalyser() {
          return { fftSize: 4, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(-0.25) };
        }
        createMediaStreamSource() {
          return { connect() {} };
        }
        async close() {
          this.state = 'closed';
        }
      }
    );
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        async decodeAudioData(sound: ArrayBuffer) {
          if (!sound.byteLength) throw new DOMException('Unable to decode audio data', 'EncodingError');
          return { getChannelData: () => new Float32Array(sound.byteLength) };
        }
      }
    );
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      requests.push(init);
      return new Response('{"text":"Hello."}');
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('sends the recording as WAV and turns the microphone off', async () => {
    vi.useFakeTimers();
    const dictation = new BrowserDictation();
    const levels: number[] = [];
    dictation.onMicLevel((level) => levels.push(level));
    await dictation.start();
    vi.advanceTimersByTime(130);
    expect(levels).toEqual([0.25, 0.25]);

    expect(await dictation.stopAndTranscribe()).toEqual({ text: 'Hello.' });
    expect((requests[0].body as ArrayBuffer).byteLength).toBe(44 + 5 * 2);
    expect(microphones[0].stop).toHaveBeenCalled();
    vi.advanceTimersByTime(130);
    expect(levels).toHaveLength(2);
  });

  it('sends nothing after a cancel', async () => {
    const dictation = new BrowserDictation();
    await dictation.start();
    await dictation.cancel();
    expect(microphones[0].stop).toHaveBeenCalled();
    await expect(dictation.stopAndTranscribe()).rejects.toThrow('Nothing is being recorded.');

    await dictation.start();
    const stopping = dictation.stopAndTranscribe();
    await dictation.cancel();
    await expect(stopping).rejects.toThrow();
    expect(requests).toEqual([]);
  });

  it('turns the microphone off if it was cancelled while asking for permission', async () => {
    const dictation = new BrowserDictation();
    const first = dictation.start();
    const second = dictation.start(); // for the next question
    await expect(first).rejects.toThrow();
    await second;
    expect(microphones.map((track) => track.stop.mock.calls.length)).toEqual([1, 0]);
    await dictation.cancel();
  });

  it('explains why the microphone is off', async () => {
    getUserMedia.mockRejectedValue(new DOMException('Permission denied', 'NotAllowedError'));
    await expect(new BrowserDictation().start()).rejects.toThrow("isn't allowed to use the microphone");
    getUserMedia.mockRejectedValue(new DOMException('Something else', 'OddError'));
    await expect(new BrowserDictation().start()).rejects.toThrow('Something else');
    vi.stubGlobal('navigator', {});
    await expect(new BrowserDictation().start()).rejects.toThrow("can't record sound here");
  });
});
