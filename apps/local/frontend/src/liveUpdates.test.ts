import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchGraph, type GraphVersion } from './liveUpdates';

class FakeEventSource {
  static open: FakeEventSource[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor(readonly url: string) {
    FakeEventSource.open.push(this);
  }
  close() {
    FakeEventSource.open = FakeEventSource.open.filter((source) => source !== this);
  }
}

const page = Object.assign(new EventTarget(), { hidden: false });

function setHidden(hidden: boolean) {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
}

/** Sends the files' version to the page, as quest does. */
async function send(files: string, images = 'i1') {
  FakeEventSource.open[0].onmessage?.({ data: JSON.stringify({ files, images }) });
  await new Promise((resolve) => setTimeout(resolve));
}

let stop = () => {};

beforeEach(() => {
  FakeEventSource.open = [];
  page.hidden = false;
  vi.stubGlobal('EventSource', FakeEventSource);
  vi.stubGlobal('document', page);
});

afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

describe('watchGraph', () => {
  it('reports changes, but not the version already on the page', async () => {
    const changes: [GraphVersion, GraphVersion][] = [];
    stop = watchGraph('/changes', async (now, before) => void changes.push([now, before]));
    await send('f1');
    expect(changes).toEqual([]);
    await send('f2', 'i2');
    expect(changes).toEqual([
      [
        { files: 'f2', images: 'i2' },
        { files: 'f1', images: 'i1' }
      ]
    ]);
  });

  it('updates once more for all the changes made during an update', async () => {
    const seen: string[] = [];
    let finish = () => {};
    stop = watchGraph('/changes', (now) => {
      seen.push(now.files);
      return new Promise<void>((resolve) => (finish = resolve));
    });
    await send('f1');
    await send('f2');
    await send('f3');
    await send('f4');
    expect(seen).toEqual(['f2']);
    finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(seen).toEqual(['f2', 'f4']);
  });

  it('gives up its connection while hidden, then catches up', async () => {
    const seen: string[] = [];
    stop = watchGraph('/changes', async (now) => void seen.push(now.files));
    await send('f1');
    setHidden(true);
    expect(FakeEventSource.open).toHaveLength(0);
    setHidden(false);
    await send('f1');
    expect(seen).toEqual([]);
    setHidden(true);
    setHidden(false);
    await send('f2');
    expect(seen).toEqual(['f2']);
    stop();
    expect(FakeEventSource.open).toHaveLength(0);
    setHidden(false);
    expect(FakeEventSource.open).toHaveLength(0);
  });

  it('learns its first version even in a tab opened in the background', async () => {
    page.hidden = true;
    const seen: string[] = [];
    stop = watchGraph('/changes', async (now) => void seen.push(now.files));
    await send('f1');
    expect(FakeEventSource.open).toHaveLength(0);
    setHidden(false);
    await send('f2');
    expect(seen).toEqual(['f2']);
  });
});
