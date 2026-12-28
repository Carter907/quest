import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadLibrary } from './api';

afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, status = 200) =>
  vi.stubGlobal('fetch', async () => new Response(body, { status }));

describe('loadLibrary', () => {
  it('returns the library', async () => {
    answer('{"name":"Library","graphs":[]}');
    expect(await loadLibrary()).toEqual({ name: 'Library', graphs: [] });
  });

  it("shows the server's own message", async () => {
    answer('{"error":"Open the newest link."}', 401);
    await expect(loadLibrary()).rejects.toThrow('Open the newest link.');
  });

  it('explains a failure without a message', async () => {
    answer('oops', 500);
    await expect(loadLibrary()).rejects.toThrow('quest answered with an error (500)');
    answer('oops');
    await expect(loadLibrary()).rejects.toThrow('quest answered with an error (200)');
  });

  it('explains when quest has stopped', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(loadLibrary()).rejects.toThrow('quest serve is still running');
  });
});
