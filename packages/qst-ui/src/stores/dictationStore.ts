import { makeAutoObservable, runInAction } from 'mobx';

export interface DictationStatus {
  ready: boolean;
  missing: string[];
  /** The folder to put Whisper in. */
  setup_dir: string;
}

/** Records and transcribes speech, one recording at a time. */
export interface DictationClient {
  getStatus(): Promise<DictationStatus>;
  /** Finishes once the microphone is on, which can wait for the user's permission. */
  start(): Promise<void>;
  stopAndTranscribe(): Promise<{ text: string }>;
  /** Turns the microphone off and forgets the recording. Does nothing without one. */
  cancel(): Promise<void>;
  /** Reports the microphone level, from 0 to 1, while recording. Returns a function that stops it. */
  onMicLevel(listener: (level: number) => void): () => void;
}

export type DictationPhase = 'idle' | 'starting' | 'recording' | 'transcribing';

/** Dictates the answer to one question. */
export class DictationStore {
  status: DictationStatus | null = null;
  phase: DictationPhase = 'idle';
  level = 0;
  seconds = 0;
  error = '';
  setupOpen = false;

  /** Changes when a recording starts or is given up, so late results can be told apart. */
  private run = 0;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly client: DictationClient) {
    makeAutoObservable<this, 'client' | 'run' | 'timer'>(this, { client: false, run: false, timer: false });
  }

  /** Call while the question is shown. Returns a function for when it's gone, which gives up any recording. */
  open(): () => void {
    void this.refresh();
    const stopListening = this.client.onMicLevel((level) => {
      if (this.phase === 'recording') this.setLevel(level);
    });
    return () => {
      stopListening();
      this.cancel();
    };
  }

  setLevel(level: number) {
    this.level = Math.max(0, Math.min(1, Number(level) || 0));
  }

  async refresh(): Promise<void> {
    try {
      const status = await this.client.getStatus();
      runInAction(() => {
        this.status = status;
        if (status.ready) this.setupOpen = false;
      });
    } catch (err) {
      this.fail(err);
    }
  }

  async start(): Promise<void> {
    if (this.phase !== 'idle') return;
    this.error = '';
    this.phase = 'starting';
    const run = ++this.run;
    try {
      if (!this.status) await this.refresh();
      if (run !== this.run || !this.status) return;
      if (!this.status.ready) {
        runInAction(() => (this.setupOpen = !this.setupOpen));
        return;
      }
      await this.client.start();
      if (run !== this.run) {
        // The question has gone while the browser asked for permission, so don't leave the microphone on.
        await this.client.cancel();
        return;
      }
      runInAction(() => {
        this.setupOpen = false;
        this.level = 0;
        this.seconds = 0;
        this.phase = 'recording';
      });
      this.timer = setInterval(() => runInAction(() => this.seconds++), 1000);
    } catch (err) {
      if (run === this.run) this.fail(err);
    } finally {
      runInAction(() => {
        if (this.phase === 'starting') this.phase = 'idle';
      });
    }
  }

  /** Returns what was said, or nothing if it failed or was given up. */
  async stop(): Promise<string> {
    if (this.phase !== 'recording') return '';
    clearInterval(this.timer);
    this.phase = 'transcribing';
    const run = this.run;
    try {
      const { text } = await this.client.stopAndTranscribe();
      return run === this.run ? text : '';
    } catch (err) {
      if (run === this.run) this.fail(err);
      return '';
    } finally {
      runInAction(() => {
        if (run === this.run) this.phase = 'idle';
      });
    }
  }

  cancel() {
    if (this.phase === 'idle') return;
    this.run++;
    clearInterval(this.timer);
    // Starting ends by itself, because a request for the microphone can't be taken back.
    if (this.phase !== 'starting') this.phase = 'idle';
    this.client.cancel().catch(() => {}); // there's nothing left to cancel
  }

  private fail(err: unknown) {
    this.error = err instanceof Error ? err.message : String(err);
  }
}
