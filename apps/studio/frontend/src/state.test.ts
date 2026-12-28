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
const GRAPH = { title: 'Open Graph', scopes: ['concept'], tours: [], guides: [GUIDE, { ...GUIDE, id: 'Maps' }] };
const QUESTION = { id: 'q1', guide_id: 'Loops', type: 'essay', prompt: 'Why?', segment: 'ALL' };
const QUIZ = {
  id: 'drills',
  title: 'Drills',
  tags: [],
  related_guides: ['Variables', 'Loops'],
  items: [QUESTION, { ...QUESTION, id: 'q2' }]
};

/** Opens Studio on /open, with a backend that can't load /unreadable. */
async function openStudio(overrides: Record<string, (...args: any[]) => unknown> = {}) {
  let questions = [QUESTION, { ...QUESTION, id: 'q2' }, { ...QUESTION, id: 'q3', guide_id: 'Maps' }];
  const responses: Record<string, (...args: any[]) => unknown> = {
    LoadGraph: (dir: string) => {
      if (dir === '/unreadable') throw new Error('this graph uses format 2');
      return { ...GRAPH, title: dir };
    },
    GetGuide: () => GUIDE,
    GetQuizItems: (_dir: string, guideId: string) =>
      questions.filter((q) => !guideId || q.guide_id === guideId),
    GetPracticeHistory: () => ({}),
    GetQuizPracticeHistory: () => ({}),
    ListStandaloneQuizzes: () => [QUIZ],
    GetStandaloneQuiz: () => QUIZ,
    RenameGuide: (_dir: string, oldId: string, newId: string) => {
      questions = questions.map((q) => (q.guide_id === oldId ? { ...q, guide_id: newId } : q));
      const guides = GRAPH.guides.map((g) => (g.id === oldId ? { ...g, id: newId } : g));
      return { saved: true, graph: { ...GRAPH, guides } };
    },
    DeleteGuide: (_dir: string, id: string) => {
      questions = questions.filter((q) => q.guide_id !== id);
      return { saved: true, graph: { ...GRAPH, guides: GRAPH.guides.filter((g) => g.id !== id) } };
    },
    ...overrides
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

describe('renaming a guide', () => {
  beforeEach(() => vi.resetModules());

  it('updates the open quiz without resetting its run', async () => {
    const { studio, calls } = await openStudio();
    await studio.quiz.selectStandaloneQuiz('drills');
    studio.quiz.startQuizRun();
    studio.quiz.nextQuizCard();

    await studio.renameGuide('Loops', 'For Loops');
    expect(calls.some((call) => call.method === 'RenameGuide')).toBe(true);
    expect(studio.quiz.selectedQuiz?.related_guides).toEqual(['Variables', 'For Loops']);
    expect(studio.quiz.quizStage).toBe('running');
    expect(studio.quiz.quizIndex).toBe(1);
  });

  it('keeps its questions in Practice', async () => {
    const { studio } = await openStudio();

    await studio.renameGuide('Loops', 'For Loops');
    expect(studio.practice.practicePool.map((q) => q.id)).toEqual(['q1', 'q2']);
  });

  it('updates the cards of a practice run without resetting it', async () => {
    const { studio, calls } = await openStudio();
    await studio.practice.startPracticeRun();
    await studio.practice.nextPracticeCard();

    await studio.renameGuide('Loops', 'For Loops');
    expect(studio.practice.practiceSession.index).toBe(1);
    await studio.practice.selfGradeEssay(true);
    const attempt = calls.find((call) => call.method === 'RecordPracticeAttempt');
    expect(attempt?.args).toEqual(['/open', 'q2', 'For Loops', true]);
    expect(studio.selectedGuideId).toBe('For Loops');
  });
});

describe('deleting a guide', () => {
  beforeEach(() => vi.resetModules());

  it('removes its deleted questions from Practice', async () => {
    const { studio } = await openStudio();
    await studio.practice.setPracticeScope('graph');
    expect(studio.practice.practicePool.map((q) => q.id)).toEqual(['q1', 'q2', 'q3']);

    await studio.deleteGuide('Loops', { unlink_references: true, item_action: 'delete' });
    expect(studio.practice.practicePool.map((q) => q.id)).toEqual(['q3']);
  });
});

describe('editing a guide while it saves', () => {
  beforeEach(() => vi.resetModules());

  /** Opens a guide for editing with saves that wait until the test finishes them. */
  async function openWithPendingSaves() {
    const pending: { body: string; finish: () => void; fail: () => void }[] = [];
    const { studio } = await openStudio({
      SaveGuide: (_dir: string, req: any) =>
        new Promise((resolve, reject) => {
          // The backend drops the final newline when it reads a guide back.
          const body = req.body.replace(/\n$/, '');
          const guide = { ...GUIDE, body, raw_content: body, tags: req.tags };
          pending.push({
            body: req.body,
            finish: () => resolve({ saved: true, graph: GRAPH, guide, validation: { issues: [] } }),
            fail: () => reject(new Error('disk full'))
          });
        })
    });
    studio.editor.startEditingGuide();
    return { studio, pending };
  }

  it('keeps text and tags added during the save', async () => {
    const { studio, pending } = await openWithPendingSaves();
    studio.editor.updateGuideDraftBody('first');
    const save = studio.editor.saveGuideDraft();
    studio.editor.updateGuideDraftBody('first and more');
    studio.editor.addGuideDraftTag('new');
    pending[0].finish();

    expect(await save).toBe(true);
    expect(studio.editor.guideDraft?.body).toBe('first and more');
    expect(studio.editor.guideDraft?.tags).toEqual(['new']);
    expect(studio.editor.guideDraft?.baselineGuide.body).toBe('first');
    expect(studio.editor.guideDraft?.saving).toBe(false);
    expect(studio.editor.isGuideDraftDirty).toBe(true);
  });

  it('is clean after a save that nothing interrupted', async () => {
    const { studio, pending } = await openWithPendingSaves();
    studio.editor.updateGuideDraftBody('first\n');
    const save = studio.editor.saveGuideDraft();
    pending[0].finish();

    expect(await save).toBe(true);
    expect(studio.editor.isGuideDraftDirty).toBe(false);
  });

  it('saves the newer edits when asked to save again', async () => {
    const { studio, pending } = await openWithPendingSaves();
    studio.editor.updateGuideDraftBody('first');
    const first = studio.editor.saveGuideDraft();
    studio.editor.updateGuideDraftBody('second');
    const second = studio.editor.saveGuideDraft();
    expect(pending).toHaveLength(1);

    pending[0].finish();
    expect(await first).toBe(true);
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[1].body).toBe('second');
    pending[1].finish();
    expect(await second).toBe(true);
    expect(studio.editor.isGuideDraftDirty).toBe(false);
  });

  it('shares one save when nothing changed in between', async () => {
    const { studio, pending } = await openWithPendingSaves();
    studio.editor.updateGuideDraftBody('first');
    const saves = [studio.editor.saveGuideDraft(), studio.editor.saveGuideDraft()];
    pending[0].finish();

    expect(await Promise.all(saves)).toEqual([true, true]);
    expect(pending).toHaveLength(1);
  });

  it('keeps every edit when the save fails', async () => {
    const { studio, pending } = await openWithPendingSaves();
    studio.editor.updateGuideDraftBody('first');
    const save = studio.editor.saveGuideDraft();
    studio.editor.updateGuideDraftBody('second');
    pending[0].fail();

    expect(await save).toBe(false);
    expect(studio.editor.guideDraft?.body).toBe('second');
    expect(studio.editor.guideDraft?.errorMessage).toContain('disk full');
    expect(studio.editor.isGuideDraftDirty).toBe(true);
  });
});
