import { afterEach, describe, expect, it, vi } from 'vitest';
import { groupBySubject, loadGraphs, parseLibrary } from './library';

const entry = (folder: string, more: object = {}) => ({
  folder,
  title: folder,
  description: '',
  subjects: [],
  authors: ['Quest'],
  guide_count: 2,
  question_count: 3,
  ...more
});
const list = (...graphs: unknown[]) => ({ schema_version: 1, graphs });

afterEach(() => vi.unstubAllGlobals());

describe('parseLibrary', () => {
  it('reads what quest build --library writes, and ignores fields added later', () => {
    const license = { name: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' };
    const graphs = parseLibrary({
      ...list(entry('calculus-1', { title: 'Calculus I', subjects: ['Mathematics'], license, stars: 5 })),
      built_at: 'today'
    });
    expect(graphs).toEqual([
      {
        folder: 'calculus-1',
        title: 'Calculus I',
        description: '',
        subjects: ['Mathematics'],
        authors: ['Quest'],
        license,
        guideCount: 2,
        questionCount: 3
      }
    ]);
  });

  it('accepts an empty archive', () => {
    expect(parseLibrary(list())).toEqual([]);
  });

  it.each([null, [], {}, { schema_version: 1 }, { schema_version: 2, graphs: [] }, list('calculus')])(
    'refuses what it cannot read: %j',
    (value) => {
      expect(() => parseLibrary(value)).toThrow();
    }
  );

  it('leaves out graphs whose folder cannot be an address', () => {
    const bad = ['', '.', '..', '../evil', '_viewer', 'a/b', 'A', 'a--b', '//evil.com', 'a?b', 'a\n', 7, undefined];
    const graphs = parseLibrary(list(entry('good'), ...bad.map((folder) => ({ ...entry('x'), folder }))));
    expect(graphs.map(({ folder }) => folder)).toEqual(['good']);
  });

  it('survives wrong types', () => {
    const [graph] = parseLibrary(
      list({ folder: 'a', title: 4, description: {}, subjects: 'Math', authors: [1, ' Ann\n Lee '], guide_count: -1 })
    );
    expect(graph).toEqual({
      folder: 'a',
      title: 'a',
      description: '',
      subjects: [],
      authors: ['Ann Lee'],
      license: null,
      guideCount: 0,
      questionCount: 0
    });
  });

  it.each(['javascript:alert(1)', 'https://creativecommons.org.evil.com/', 'http://creativecommons.org/', undefined])(
    'keeps the name of a license but not the address %s',
    (url) => {
      const [graph] = parseLibrary(list(entry('a', { license: { name: 'CC BY 4.0', url } })));
      expect(graph.license).toEqual({ name: 'CC BY 4.0', url: '' });
    }
  );
});

describe('groupBySubject', () => {
  it('lists graphs by title under each subject, with Other last', () => {
    const graphs = parseLibrary(
      list(
        entry('z', { title: 'Week 10', subjects: ['Zoology', 'art'] }),
        entry('y', { title: 'Week 9', subjects: ['Art'] }),
        entry('x')
      )
    );
    const groups = groupBySubject(graphs).map(({ name, id, graphs }) => [name, id, graphs.map(({ title }) => title)]);
    expect(groups).toEqual([
      ['Art', 'subject-art', ['Week 9', 'Week 10']],
      ['Zoology', 'subject-zoology', ['Week 10']],
      ['Other', 'subject-other', ['x']]
    ]);
  });

  it('lists a graph once if it names a subject twice', () => {
    const [group] = groupBySubject(parseLibrary(list(entry('a', { subjects: ['Art', 'art'] }))));
    expect(group.graphs).toHaveLength(1);
  });
});

describe('loadGraphs', () => {
  const load = () => loadGraphs(new AbortController().signal);

  it('fails when the list is missing', async () => {
    vi.stubGlobal('fetch', async () => new Response('Not found', { status: 404 }));
    await expect(load()).rejects.toThrow('404');
  });

  it('fails when the answer is a page instead', async () => {
    vi.stubGlobal('fetch', async () => new Response('<!doctype html>'));
    await expect(load()).rejects.toThrow();
  });
});
