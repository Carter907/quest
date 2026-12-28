import { describe, expect, it, vi } from 'vitest';
import { DictationStore, type DictationClient } from './dictationStore';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A client whose microphone and transcript arrive when the test says so. */
function fakeClient(ready = true) {
  const mic = deferred<void>();
  const transcript = deferred<{ text: string }>();
  let listener: ((level: number) => void) | null = null;
  const client = {
    getStatus: vi.fn(async () => ({ ready, missing: ready ? [] : ['whisper-cli'], setup_dir: '/stt' })),
    start: vi.fn(() => mic.promise),
    stopAndTranscribe: vi.fn(() => transcript.promise),
    cancel: vi.fn(async () => {}),
    onMicLevel: (next) => {
      listener = next;
      return () => (listener = null);
    }
  } satisfies DictationClient;
  return { client, mic, transcript, speak: (level: number) => listener?.(level) };
}

async function record() {
  const fake = fakeClient();
  const store = new DictationStore(fake.client);
  const close = store.open();
  fake.mic.resolve();
  await store.start();
  return { ...fake, store, close };
}

describe('DictationStore', () => {
  it('records, then returns what was said', async () => {
    vi.useFakeTimers();
    const { client, transcript, speak, store } = await record();
    expect(store.phase).toBe('recording');
    speak(0.5);
    vi.advanceTimersByTime(3000);
    expect([store.level, store.seconds]).toEqual([0.5, 3]);

    const text = store.stop();
    expect(store.phase).toBe('transcribing');
    transcript.resolve({ text: 'Because it sinks.' });
    expect(await text).toBe('Because it sinks.');
    expect(store.phase).toBe('idle');
    vi.advanceTimersByTime(3000);
    expect(store.seconds).toBe(3);
    expect(client.cancel).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('turns the microphone off if the question has gone before it starts', async () => {
    const { client, mic, ...fake } = fakeClient();
    const store = new DictationStore(client);
    const close = store.open();
    const starting = store.start();
    await vi.waitFor(() => expect(client.start).toHaveBeenCalled());
    expect(store.phase).toBe('starting');
    void store.start(); // a second click does nothing
    close();
    client.cancel.mockClear();

    mic.resolve();
    await starting;
    expect(client.start).toHaveBeenCalledTimes(1);
    expect(client.cancel).toHaveBeenCalledTimes(1);
    expect(store.phase).toBe('idle');
    fake.speak(1);
    expect(store.level).toBe(0);
  });

  it('drops words for a question that has gone', async () => {
    const { client, transcript, store, close } = await record();
    const text = store.stop();
    close();
    transcript.resolve({ text: 'Too late' });
    expect(await text).toBe('');
    expect(client.cancel).toHaveBeenCalled();
  });

  it('shows what went wrong, and can try again', async () => {
    const { client, transcript, store } = await record();
    transcript.reject(new Error('No speech was heard.'));
    expect(await store.stop()).toBe('');
    expect([store.phase, store.error]).toEqual(['idle', 'No speech was heard.']);

    client.start.mockRejectedValueOnce('no microphone'); // Studio fails with plain text
    await store.start();
    expect([store.phase, store.error]).toEqual(['idle', 'no microphone']);
    await store.start();
    expect([store.phase, store.error]).toEqual(['recording', '']);
    store.cancel();
    expect(store.phase).toBe('idle');
  });

  it('shows how to set Whisper up instead of recording', async () => {
    const { client } = fakeClient(false);
    const store = new DictationStore(client);
    await store.start();
    expect([store.phase, store.setupOpen]).toEqual(['idle', true]);
    expect(client.start).not.toHaveBeenCalled();
    client.getStatus.mockResolvedValue({ ready: true, missing: [], setup_dir: '/stt' });
    await store.refresh();
    expect(store.setupOpen).toBe(false);
  });
});
