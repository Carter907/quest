import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGraph,
  GraphApi,
  loadFolder,
  loadLibrary,
  loadRecentFolders,
  NoteApi,
  openLibrary
} from './api';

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
    await loadRecentFolders();
    await openLibrary('C:\\Graphs');
    await createGraph('lib1', 'knots', { title: 'Knots' });
    expect(requests).toEqual([
      ['GET', '/api/folders?path=', undefined],
      ['GET', '/api/folders?path=%2Fhome%2Fme%2FC%20%26%20C%2B%2B%20%231', undefined],
      ['GET', '/api/folders/recent', undefined],
      ['POST', '/api/library', '{"path":"C:\\\\Graphs"}'],
      [
        'POST',
        '/api/libraries/lib1/graphs',
        '{"folder":"knots","settings":{"title":"Knots"}}'
      ]
    ]);
  });
});

describe('NoteApi', () => {
  it('keeps learners out of the library, and names whole', async () => {
    const requests: unknown[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      requests.push([init?.method ?? 'GET', url, init?.body]);
      return new Response('{}');
    });
    const learners = new NoteApi('learners', 'lib1');
    const styles = new NoteApi('styles', 'lib1');
    await learners.list();
    await learners.create({ name: 'Sam', description: 'd', text: 't' });
    await learners.save('50% #1', { description: 'd', text: 't' }, 'r1');
    await styles.read('Calm');
    await styles.uses('Calm');
    await styles.delete('Calm', 'r2');
    const style = '/api/libraries/lib1/styles/Calm';
    expect(requests).toEqual([
      ['GET', '/api/learners', undefined],
      ['POST', '/api/learners', '{"name":"Sam","description":"d","text":"t"}'],
      ['PUT', '/api/learners/50%25%20%231', '{"description":"d","text":"t","base_revision":"r1"}'],
      ['GET', style, undefined],
      ['GET', `${style}/uses`, undefined],
      ['POST', `${style}/delete`, '{"base_revision":"r2"}']
    ]);
  });
});

describe('GraphApi', () => {
  it('marks a graph in a folder as opened', async () => {
    const requests: unknown[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      requests.push([init?.method, url]);
      return new Response('{}');
    });
    await new GraphApi('lib1', 'Maps/PostGIS').markOpened();
    expect(requests).toEqual([['POST', '/api/libraries/lib1/graphs/Maps%2FPostGIS/opened']]);
  });

  it('downloads a website, or explains why it cannot', async () => {
    let sent: unknown;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      sent = [init?.method, url, JSON.parse(String(init?.body))];
      return new Response('zip');
    });
    const api = new GraphApi('lib1', 'Maps/PostGIS');
    const choices = { materials: ['.materials/a b.pdf'], allow_search: true };
    expect(await (await api.downloadSite(choices)).text()).toBe('zip');
    expect(sent).toEqual(['POST', '/api/libraries/lib1/graphs/Maps%2FPostGIS/share', choices]);

    answer('{"error":"The graph has errors now."}', 409);
    await expect(api.downloadSite(choices)).rejects.toThrow('The graph has errors now.');
  });
});
