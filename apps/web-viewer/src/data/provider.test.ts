import { afterEach, describe, expect, it, vi } from 'vitest';
import { FetchDataProvider } from './provider';

function publish(graph: object) {
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ graph })));
  return new FetchDataProvider('/data').loadManifest();
}

describe('loadManifest', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the credits', async () => {
    const license = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
    const { graph } = await publish({ title: 'Test', authors: ['Ada'], license });
    expect(graph.authors).toEqual(['Ada']);
    expect(graph.license).toEqual(license);
  });

  it('reads the sources', async () => {
    const sources = [{ title: 'Book', by: 'Ada' }];
    const { graph } = await publish({ title: 'Test', sources });
    expect(graph.sources).toEqual(sources);
  });

  it('reads the subjects', async () => {
    const { graph } = await publish({ title: 'Test', subjects: ['Mathematics', 'Law'] });
    expect(graph.subjects).toEqual(['Mathematics', 'Law']);
  });

  it('loads releases published without subjects, credits or sources', async () => {
    const { graph } = await publish({ title: 'Test' });
    expect(graph.subjects).toEqual([]);
    expect(graph.authors).toEqual([]);
    expect(graph.license).toBeNull();
    expect(graph.sources).toEqual([]);
  });
});
