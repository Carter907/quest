import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGraph, loadFolder, loadLibrary, openLibrary } from './api';

afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, status = 200) =>
  vi.stubGlobal('fetch', async () => new Response(body, { status }));

describe('loadLibrary', () => {
  it('returns the library', async () => {
    answer('{"id":"lib1","name":"Library"}');
    expect(await loadLibrary()).toEqual({ id: 'lib1', name: 'Library' });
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

describe('libraries', () => {
  it('sends folders whole, whatever is in their names', async () => {
    const requests: unknown[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      requests.push([init?.method ?? 'GET', url, init?.body]);
      return new Response('{}');
    });
    await loadFolder();
    await loadFolder('/home/me/C & C++ #1');
    await openLibrary('C:\\Graphs');
    await createGraph('lib1', 'knots', { title: 'Knots' });
    expect(requests).toEqual([
      ['GET', '/api/folders?path=', undefined],
      ['GET', '/api/folders?path=%2Fhome%2Fme%2FC%20%26%20C%2B%2B%20%231', undefined],
      ['POST', '/api/library', '{"path":"C:\\\\Graphs"}'],
      [
        'POST',
        '/api/libraries/lib1/graphs',
        '{"folder":"knots","settings":{"title":"Knots"}}'
      ]
    ]);
  });
});
