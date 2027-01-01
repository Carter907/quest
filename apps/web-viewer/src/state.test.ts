import { beforeEach, describe, expect, it, vi } from 'vitest';
import { folderOf, fontsBeside } from './site';

const GUIDES = ['Arrays', 'Loops', 'Variables'];

const MANIFEST = {
  graph: {
    title: 'Test',
    description: '',
    scopes: ['concept'],
    tours: [{ name: 'Basics', guides: ['Variables', 'Loops', 'Arrays'] }],
    guides: GUIDES.map((id) => ({
      id,
      scope: 'concept',
      line_count: 1,
      prerequisites: [],
      sub_guides: [],
      data_path: `guides/${id}.json`
    }))
  },
  standalone_quizzes: [],
  item_counts_by_guide: { Loops: 2, Arrays: 1 }
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Opens the viewer at a path and records the addresses it adds to the browser's history. */
async function openViewer(
  path: string,
  storage = new Map<string, string>(),
  pageAttributes: string[] = []
) {
  const location = { origin: 'http://localhost', pathname: '/', search: '', hash: '' };
  const pushed: string[] = [];
  const go = (url: string) => {
    const { pathname, search, hash } = new URL(url, location.origin);
    Object.assign(location, { pathname, search, hash });
  };
  go(path);
  vi.stubGlobal('window', {
    innerWidth: 1280,
    location,
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key)
    },
    history: {
      pushState: (_: unknown, __: string, url: string) => {
        pushed.push(url);
        go(url);
      },
      replaceState: (_: unknown, __: string, url: string) => go(url)
    }
  });
  vi.stubGlobal('document', {
    documentElement: {
      style: {},
      dataset: {},
      hasAttribute: (name: string) => pageAttributes.includes(name)
    }
  });
  const fetched: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    const url = decodeURIComponent(String(input));
    fetched.push(url);
    const guide = GUIDES.find((id) => url.includes(`guides/${id}`));
    const body = url.includes('manifest.json')
      ? MANIFEST
      : guide
        ? { id: guide, scope: 'concept', body: `# ${guide}`, prerequisites: [], sub_guides: [] }
        : [];
    return new Response(JSON.stringify(body));
  });
  vi.resetModules();
  const { studio } = await import('./state');
  await studio.loadBundle();
  await settle();
  return { studio, location, pushed, go, storage, fetched };
}

describe('welcome page', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens at the root and leaves the address alone', async () => {
    const { studio, location, pushed } = await openViewer('/');
    expect(studio.loadError).toBe('');
    expect(studio.welcomeOpen).toBe(true);
    expect(studio.questionCount).toBe(3);
    expect(location.pathname).toBe('/');
    expect(pushed).toEqual([]);
  });

  it('stays out of the way of links', async () => {
    const { studio } = await openViewer('/#/guide/Loops');
    expect(studio.welcomeOpen).toBe(false);
    expect(studio.selectedGuideId).toBe('Loops');
  });

  it('starts with the first guide of the tour', async () => {
    const { studio, pushed } = await openViewer('/');
    studio.openGuide(studio.startGuideId);
    await settle();
    expect(studio.welcomeOpen).toBe(false);
    expect(pushed).toEqual(['/#/guide/Variables']);
  });

  it('adds one history entry when search opens another guide', async () => {
    const { studio, pushed } = await openViewer('/');
    studio.setWorkspaceMode('graph');
    await studio.selectGuide('Arrays');
    await settle();
    expect(pushed).toEqual(['/#/guide/Arrays']);
  });

  it('opens the map with one history entry', async () => {
    const { studio, pushed } = await openViewer('/');
    studio.openGraphView('map');
    await settle();
    expect(pushed).toEqual(['/#/guide/Variables?view=map']);
  });

  it('returns from a guide, and Back reopens that guide', async () => {
    const { studio, pushed, go } = await openViewer('/#/guide/Loops');
    studio.showWelcome();
    expect(studio.welcomeOpen).toBe(true);
    expect(pushed).toEqual(['/']);

    go('/#/guide/Loops');
    await studio.handlePopState();
    expect(studio.welcomeOpen).toBe(false);
    expect(studio.selectedGuideId).toBe('Loops');
  });
});

describe('last guide', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('is offered on the next visit', async () => {
    const { storage } = await openViewer('/#/guide/Loops');
    const { studio, pushed } = await openViewer('/', storage);
    expect(studio.resumeGuideId).toBe('Loops');

    studio.setWorkspaceMode('graph');
    await settle();
    expect(pushed).toEqual(['/#/guide/Loops']);
  });

  it('ignores the guide loaded behind the welcome page', async () => {
    const { studio } = await openViewer('/');
    expect(studio.selectedGuideId).toBe('Variables');
    expect(studio.resumeGuideId).toBe('');

    studio.setWorkspaceMode('graph');
    studio.layout.setGraphCenterView('map');
    await settle();
    expect(studio.resumeGuideId).toBe('');
  });

  it('skips the guide passed through on the way to another', async () => {
    const { studio, storage } = await openViewer('/');
    const saved: string[] = [];
    const set = storage.set.bind(storage);
    storage.set = (key, value) => {
      if (key === 'qst_last_guides') saved.push(value);
      return set(key, value);
    };
    studio.setWorkspaceMode('graph');
    await studio.selectGuide('Arrays');
    await settle();
    expect(saved).toEqual(['{"/#":"Arrays"}']);
  });

  it('is kept apart for each graph and dropped when the guide is gone', async () => {
    const storage = new Map([['qst_last_guides', '{"Other":"Loops","/#":"Deleted"}']]);
    const { studio } = await openViewer('/', storage);
    expect(studio.resumeGuideId).toBe('');

    studio.openGuide('Arrays');
    await settle();
    expect(JSON.parse(storage.get('qst_last_guides')!)).toEqual({
      Other: 'Loops',
      '/#': 'Arrays'
    });
  });

  it('survives damaged storage', async () => {
    const { studio } = await openViewer('/', new Map([['qst_last_guides', '{oops']]));
    expect(studio.loadError).toBe('');
    expect(studio.resumeGuideId).toBe('');
  });

  it('is forgotten when progress is reset', async () => {
    const { studio, storage } = await openViewer('/#/guide/Loops');
    expect(studio.resumeGuideId).toBe('Loops');
    studio.resetAllProgress();
    await settle();
    expect(studio.resumeGuideId).toBe('');
    expect(storage.has('qst_last_guides')).toBe(false);
  });
});

describe('notes and progress', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  const time = '2026-01-01T00:00:00.000Z';
  const note = { id: 'n', guide_id: 'Loops', text: 'mine', created_at: time, updated_at: time };
  const checks = { done: true };
  const backup = JSON.stringify({ notes: { n: note }, curriculum_checks: checks });

  it('imports both, and resets only the progress', async () => {
    const { studio, storage } = await openViewer('/');
    expect((await studio.importProgressText(backup)).message).toContain('1 new or updated notes');
    expect(studio.notes?.notes).toEqual({ n: note });
    expect(studio.curriculum.curriculumChecks).toEqual(checks);

    studio.resetAllProgress();
    expect(studio.curriculum.curriculumChecks).toEqual({});
    expect(JSON.parse(storage.get('qst_notes_v1')!)).toEqual({ n: note });
    expect(studio.notes?.count).toBe(1);
  });

  it('imports nothing if the notes cannot be saved', async () => {
    const { studio, storage } = await openViewer('/', new Map([['qst_notes_v1', '{oops']]));
    expect(await studio.importProgressText(backup)).toMatchObject({ ok: false });
    expect(studio.curriculum.curriculumChecks).toEqual({});
    expect(storage.get('qst_notes_v1')).toBe('{oops');
  });
});

describe('websites', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  const checks = JSON.stringify({ curriculum_checks: { done: true } });

  it('loads everything from its own folder', async () => {
    const { studio, fetched } = await openViewer('/maps/one/');
    expect(studio.loadError).toBe('');
    expect(fetched).toContain('/maps/one/data/manifest.json');
    expect(fetched.every((url) => url.startsWith('/maps/one/data/'))).toBe(true);
    const { backend } = studio;
    expect(backend.capabilities.mathliveFontsDir).toBe(
      new URL('mathlive/fonts', import.meta.url).href
    );
    expect(backend.resolveMaterialUrl!('materials/a.pdf')).toBe('/maps/one/data/materials/a.pdf');
    expect(backend.resolveImageUrl!('/data/media/a%20b.png', '')).toBe(
      '/maps/one/data/media/a%20b.png'
    );
    expect(backend.resolveImageUrl!('https://example.com/a.png', '')).toBe(
      'https://example.com/a.png'
    );
  });

  it('keeps addresses after a #, so a host needs only one page', async () => {
    const { studio, location, pushed, go } = await openViewer('/one/');
    expect(studio.welcomeOpen).toBe(true);
    expect(location.hash).toBe('');
    studio.openGuide('Loops');
    await settle();
    expect(pushed).toEqual(['/one/#/guide/Loops']);
    expect(studio.getShareableUrl()).toBe('http://localhost/one/#/guide/Loops');

    go('/one/');
    await studio.handlePopState();
    expect(studio.welcomeOpen).toBe(true);
  });

  it('opens links to guides, lines and the map', async () => {
    const { studio, pushed } = await openViewer('/one/index.html#/guide/Loops?lines=1&view=map');
    expect(studio.selectedGuideId).toBe('Loops');
    expect(studio.selectedRanges).toEqual([{ start: 1, end: 1 }]);
    expect(studio.layout.graphCenterView).toBe('map');
    studio.openGuide('Arrays');
    await settle();
    expect(pushed[0]).toMatch(/^\/one\/#\/guide\/Arrays/);
  });

  it('stays put when a link leads to a place on the page', async () => {
    const { studio, location, go } = await openViewer('/one/#/guide/Loops');
    go('/one/#examples');
    await studio.handlePopState();
    expect(location.hash).toBe('#/guide/Loops');
    expect(studio.welcomeOpen).toBe(false);
    expect(studio.selectedGuideId).toBe('Loops');
  });

  it('keeps the progress and notes of graphs on one domain apart', async () => {
    const time = '2026-01-01T00:00:00.000Z';
    const note = { id: 'n', guide_id: 'Loops', text: 'mine', created_at: time, updated_at: time };
    const storage = new Map<string, string>();
    const one = await openViewer('/one/#/guide/Loops', storage);
    await one.studio.importProgressText(
      JSON.stringify({ ...JSON.parse(checks), notes: { n: note } })
    );

    const two = await openViewer('/two/', storage);
    expect(await two.studio.backend.loadCurriculumChecks()).toEqual({});
    expect(await two.studio.backend.notes!.loadNotes()).toEqual({});
    expect(two.studio.resumeGuideId).toBe('');
    two.studio.resetAllProgress();

    const again = await openViewer('/one/', storage);
    expect(await again.studio.backend.loadCurriculumChecks()).toEqual({ done: true });
    expect(await again.studio.backend.notes!.loadNotes()).toEqual({ n: note });
    expect(again.studio.resumeGuideId).toBe('Loops');
  });

  it('keeps using the progress saved by a graph that has the whole site', async () => {
    const { studio, storage, fetched } = await openViewer('/');
    await studio.importProgressText(checks);
    expect(storage.has('qst_curriculum_checks_v1')).toBe(true);
    expect(fetched).toContain('/data/manifest.json');
  });

  it.each([
    ['its own viewer', 'https://a.test/one/assets/index-1.js', 'https://a.test/one/assets/mathlive/fonts'],
    [
      'a shared viewer',
      'https://a.test/_viewer/assets/index-1.js',
      'https://a.test/_viewer/assets/mathlive/fonts'
    ]
  ])('finds the math fonts of %s', (_, script, fonts) => {
    expect(fontsBeside(script)).toBe(fonts);
  });

  it('shows HTML as text only when the page asks for it', async () => {
    await openViewer('/one/');
    let { renderMarkdownWithLatex } = await import('@qst/ui/markdown');
    expect(renderMarkdownWithLatex('a <b>c</b>')).toContain('<b>c</b>');

    await openViewer('/one/', new Map(), ['data-plain-html']);
    ({ renderMarkdownWithLatex } = await import('@qst/ui/markdown'));
    expect(renderMarkdownWithLatex('a <b>c</b>')).toContain('&lt;b&gt;c&lt;/b&gt;');
  });

  it('never loads from another domain', () => {
    expect(folderOf('//example.com/')).toBe('/example.com/');
    expect(folderOf('/one/index.html')).toBe('/one/');
  });
});
