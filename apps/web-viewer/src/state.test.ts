import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUIDES = ['Arrays', 'Loops', 'Variables'];

const MANIFEST = {
  graph: {
    title: 'Test',
    description: '',
    scopes: ['concept'],
    adherences: [],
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

/** Opens the viewer at a path and records the addresses it adds to the browser's history. */
async function openViewer(path: string) {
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
  return { studio, location, pushed, go };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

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
