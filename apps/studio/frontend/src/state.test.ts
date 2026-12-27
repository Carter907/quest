import { beforeEach, describe, expect, it, vi } from 'vitest';

const GUIDE = {
  id: 'Loops',
  scope: 'concept',
  body: '# Loops',
  raw_content: '# Loops',
  prerequisites: [],
  sub_guides: [],
  tags: []
};
const GRAPH = { title: 'Open Graph', scopes: ['concept'], tours: [], guides: [GUIDE] };
const QUESTION = { id: 'q1', guide_id: 'Loops', type: 'essay', prompt: 'Why?', segment: 'ALL' };

/** Opens Studio on /open, with a backend that can't load /unreadable. */
async function openStudio() {
  const responses: Record<string, (...args: any[]) => unknown> = {
    LoadGraph: (dir: string) => {
      if (dir === '/unreadable') throw new Error('this graph uses format 2');
      return { ...GRAPH, title: dir };
    },
    GetGuide: () => GUIDE,
    GetQuizItems: () => [QUESTION],
    GetPracticeHistory: () => ({}),
    GetQuizPracticeHistory: () => ({})
  };
  const calls: { method: string; args: any[] }[] = [];
  const App = new Proxy(
    {},
    {
      get:
        (_, method: string) =>
        async (...args: any[]) => {
          calls.push({ method, args });
          return responses[method]?.(...args) ?? [];
        }
    }
  );
  const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { innerWidth: 1280, localStorage, go: { main: { App } } });
  const { studio } = await import('./state');
  await studio.handleLoadGraph('/open');
  expect(studio.statusMessage).toContain('Loaded "/open"');
  calls.length = 0;
  return { studio, calls };
}

describe('opening a graph that fails to load', () => {
  beforeEach(() => vi.resetModules());

  it('keeps saving to the graph that is still open', async () => {
    const { studio, calls } = await openStudio();

    await studio.handleLoadGraph('/unreadable');
    expect(studio.statusMessage).toContain('this graph uses format 2');
    expect(studio.graph?.title).toBe('/open');

    studio.builder.loadBankItemIntoBuilder(QUESTION as any);
    await studio.builder.saveItem();
    const save = calls.find((call) => call.method === 'SaveQuizItem');
    expect(save?.args[0]).toBe('/open');
  });

  it('keeps the guide being edited', async () => {
    const { studio } = await openStudio();
    studio.editor.startEditingGuide();

    await studio.handleLoadGraph('/unreadable');
    expect(studio.editor.guideDraft?.guideId).toBe('Loops');
  });

  it('still switches to a graph that loads', async () => {
    const { studio } = await openStudio();
    studio.editor.startEditingGuide();

    await studio.handleLoadGraph('/other');
    expect(studio.graphDir).toBe('/other');
    expect(studio.graph?.title).toBe('/other');
    expect(studio.editor.guideDraft).toBeNull();
  });
});
