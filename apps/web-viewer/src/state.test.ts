import { beforeEach, describe, expect, it, vi } from 'vitest';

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
async function openViewer(path: string, storage = new Map<string, string>()) {
  const location = { origin: 'http://localhost', pathname: '/', search: '' };
  const pushed: string[] = [];
  const go = (url: string) => {
    const { pathname, search } = new URL(url, location.origin);
    Object.assign(location, { pathname, search });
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
  vi.stubGlobal('fetch', async (input: string) => {
    const url = decodeURIComponent(String(input));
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
  return { studio, location, pushed, go, storage };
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
    const { studio } = await openViewer('/guide/Loops');
    expect(studio.welcomeOpen).toBe(false);
    expect(studio.selectedGuideId).toBe('Loops');
  });

  it('starts with the first guide of the tour', async () => {
    const { studio, pushed } = await openViewer('/');
    studio.openGuide(studio.startGuideId);
    await settle();
    expect(studio.welcomeOpen).toBe(false);
    expect(pushed).toEqual(['/guide/Variables']);
  });

  it('adds one history entry when search opens another guide', async () => {
    const { studio, pushed } = await openViewer('/');
    studio.setWorkspaceMode('graph');
    await studio.selectGuide('Arrays');
    await settle();
    expect(pushed).toEqual(['/guide/Arrays']);
  });

  it('opens the map with one history entry', async () => {
    const { studio, pushed } = await openViewer('/');
    studio.openGraphView('map');
    await settle();
    expect(pushed).toEqual(['/guide/Variables?view=map']);
  });

  it('returns from a guide, and Back reopens that guide', async () => {
    const { studio, pushed, go } = await openViewer('/guide/Loops');
    studio.showWelcome();
    expect(studio.welcomeOpen).toBe(true);
    expect(pushed).toEqual(['/']);

    go('/guide/Loops');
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
    const { storage } = await openViewer('/guide/Loops');
    const { studio, pushed } = await openViewer('/', storage);
    expect(studio.resumeGuideId).toBe('Loops');

    studio.setWorkspaceMode('graph');
    await settle();
    expect(pushed).toEqual(['/guide/Loops']);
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
    expect(saved).toEqual(['{"Test":"Arrays"}']);
  });

  it('is kept apart for each graph and dropped when the guide is gone', async () => {
    const storage = new Map([['qst_last_guides', '{"Other":"Loops","Test":"Deleted"}']]);
    const { studio } = await openViewer('/', storage);
    expect(studio.resumeGuideId).toBe('');

    studio.openGuide('Arrays');
    await settle();
    expect(JSON.parse(storage.get('qst_last_guides')!)).toEqual({
      Other: 'Loops',
      Test: 'Arrays'
    });
  });

  it('survives damaged storage', async () => {
    const { studio } = await openViewer('/', new Map([['qst_last_guides', '{oops']]));
    expect(studio.loadError).toBe('');
    expect(studio.resumeGuideId).toBe('');
  });

  it('is forgotten when progress is reset', async () => {
    const { studio, storage } = await openViewer('/guide/Loops');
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
