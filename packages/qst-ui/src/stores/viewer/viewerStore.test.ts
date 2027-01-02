import { configure } from 'mobx';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QstBackend } from '../../backend';
import type { journal } from '../../models';
import type { DataProvider } from './dataProvider';
import { ViewerStore } from './viewerStore';

configure({ enforceActions: 'never' });

interface Files {
  guides: Record<string, string>;
  questions: string[];
  quizzes: Record<string, string[]>;
  curriculums: Record<string, string[]>;
  problem?: string;
  notes?: Record<string, journal.NoteDTO>;
}

const question = (id: string) => ({ id, guide_id: 'B', type: 'essay', prompt: id });

/** Opens a graph whose files the test can change. */
async function open(files: Files) {
  const answer = async (value: () => unknown) => {
    if (files.problem) throw new Error(files.problem);
    return structuredClone(value()) as any;
  };
  const source = {
    capabilities: { mathliveFontsDir: '' },
    clearCache() {},
    loadManifest: () =>
      answer(() => ({
        graph: {
          title: 'Demo',
          scopes: [],
          tours: [],
          guides: Object.keys(files.guides).map((id) => ({
            id,
            scope: '',
            prerequisites: [],
            sub_guides: [],
            folder_path: ''
          }))
        },
        standalone_quizzes: Object.keys(files.quizzes).map((id) => ({ id, title: id })),
        curriculums: Object.keys(files.curriculums).map((id) => ({ id, title: id })),
        item_counts_by_guide: {}
      })),
    loadAllItems: () => answer(() => files.questions.map(question)),
    loadGuide: (id: string) =>
      answer(() => ({ id, body: files.guides[id], folder_path: '', scope: '' })),
    loadStandaloneQuiz: (id: string) =>
      answer(() => ({ id, title: id, items: files.quizzes[id].map(question) })),
    loadCurriculum: (id: string) =>
      answer(() => ({
        id,
        title: id,
        signoff_checklist: [],
        units: files.curriculums[id].map((unit) => ({
          id: unit,
          title: unit,
          topics: [],
          guides: [],
          readings: [],
          materials: [],
          quizzes: [],
          projects: [],
          done_criteria: []
        }))
      })),
    loadPracticeHistory: async () => ({}),
    loadQuizHistory: async () => ({}),
    loadCurriculumChecks: async () => ({}),
    notes: files.notes && { loadNotes: async () => structuredClone(files.notes) }
  };
  const store = new ViewerStore(source as DataProvider, source as unknown as QstBackend);
  await store.init();
  return store;
}

const demo = (): Files => ({
  guides: { A: 'one', B: 'first\n\nsecond\n\nthird' },
  questions: ['q1', 'q2'],
  quizzes: { early: ['x'], late: ['y'] },
  curriculums: { plan: ['u1', 'u2'] }
});

describe('notes', () => {
  const note = (guide_id: string, line: number, quote: string): journal.NoteDTO => ({
    id: 'n',
    guide_id,
    passages: [{ start: line, end: line, quote }],
    text: 'x',
    created_at: '',
    updated_at: ''
  });

  it('opens a note where its text is now', async () => {
    const store = await open({ ...demo(), notes: { n: note('B', 1, 'third') } });
    await store.openNote(store.notes!.notes.n);
    expect(store.selectedGuideId).toBe('B');
    expect(store.selectedRanges).toEqual([{ start: 5, end: 5 }]);
    await store.openNote(store.notes!.notes.n); // again, with the guide open
    expect(store.selectedRanges).toEqual([{ start: 5, end: 5 }]);
  });

  it('follows edits to the guide and the notes', async () => {
    const files = { ...demo(), notes: { n: note('B', 1, 'first') } };
    const store = await open(files);
    store.setWorkspaceMode('graph');
    await store.selectGuide('B');
    files.guides.B = 'new\n\nfirst';
    files.notes.n.text = 'renamed elsewhere';
    await store.refresh();
    expect(store.notes!.guideNotes[0].text).toBe('renamed elsewhere');
    expect(store.notes!.places.get('n')).toEqual({ ranges: [{ start: 3, end: 3 }], missing: [] });
  });

  it('is left out of an app without them', async () => {
    expect((await open(demo())).notes).toBeUndefined();
  });
});

describe('refresh', () => {
  it('shows a new version of the open guide', async () => {
    const files = demo();
    const store = await open(files);
    store.setWorkspaceMode('graph');
    await store.selectGuide('B');
    store.selectedRanges = [{ start: 3, end: 5 }];

    files.guides.B = 'first\n\nnew second';
    files.guides.C = 'added';
    await store.refresh();
    expect(store.selectedGuideId).toBe('B');
    expect(store.guideRenderedBlocks).toHaveLength(2);
    expect(store.graph?.guides.map((g) => g.id)).toEqual(['A', 'B', 'C']);
    expect(store.selectedRanges).toEqual([{ start: 3, end: 3 }]);
    expect(store.notices.notices).toEqual([]);
  });

  it('leaves everything alone if nothing it shows has changed', async () => {
    const store = await open(demo());
    const { graph, selectedGuide, guideRenderedBlocks } = store;
    await store.refresh();
    expect(store.graph).toBe(graph);
    expect(store.selectedGuide).toBe(selectedGuide);
    expect(store.guideRenderedBlocks).toBe(guideRenderedBlocks);
  });

  it('opens another guide if the open one is gone, and says so', async () => {
    const files = demo();
    const store = await open(files);
    store.setWorkspaceMode('graph');
    await store.selectGuide('B');
    delete files.guides.B;
    await store.refresh();
    expect(store.selectedGuide?.id).toBe('A');
    expect(store.notices.notices.map((n) => n.text)).toEqual(['"B" was renamed or deleted.']);

    files.guides = {};
    await store.refresh();
    expect(store.selectedGuideId).toBe('');
    expect(store.selectedGuide).toBeNull();
  });

  it('keeps the page during a mistake, then clears the message', async () => {
    const files = demo();
    const store = await open(files);
    files.problem = 'items.yaml: line 2';
    await store.refresh();
    expect(store.selectedGuide?.id).toBe('A');
    expect(store.loadError).toBe('');
    expect(store.notices.notices.map((n) => n.text)).toEqual([
      "Can't show the latest changes: items.yaml: line 2"
    ]);
    files.problem = undefined;
    await store.refresh();
    expect(store.notices.notices).toEqual([]);
  });

  it('opens a graph that had a mistake when the page loaded', async () => {
    const files = { ...demo(), problem: 'bad manifest' };
    const store = await open(files);
    expect(store.loadError).toBe('bad manifest');
    files.problem = '';
    await store.refresh();
    expect(store.loadError).toBe('');
    expect(store.graph?.title).toBe('Demo');
  });

  it('keeps the questions and answers of a run in progress', async () => {
    const files = demo();
    const store = await open(files);
    store.setWorkspaceMode('quizzes');
    await store.quiz.selectStandaloneQuiz('late');
    store.quiz.startQuizRun();
    store.quiz.quizSession.answer.text = 'half an answer';
    await store.practice.setPracticeScope('graph');
    await store.practice.startPracticeRun();

    files.quizzes.late = ['y', 'z'];
    files.questions = ['q2', 'q3', 'q4'];
    await store.refresh();
    expect(store.quiz.quizDeck.map((q) => q.id)).toEqual(['y']);
    expect(store.quiz.quizAnswer.text).toBe('half an answer');
    expect(store.quiz.selectedQuiz?.items.map((q) => q.id)).toEqual(['y', 'z']);
    expect(store.practice.practiceDeck.map((q) => q.id)).toEqual(['q1', 'q2']);

    // Even deleting the quiz doesn't end the run.
    delete files.quizzes.late;
    await store.refresh();
    expect(store.quiz.quizStage).toBe('running');
    store.quiz.quizSession.exitRun();
    await store.refresh();
    expect(store.quiz.selectedQuiz?.id).toBe('early');
  });

  it('stays on the same curriculum unit while it exists', async () => {
    const files = demo();
    const store = await open(files);
    store.setWorkspaceMode('curriculums');
    await store.curriculum.selectCurriculum('plan', { unitId: 'u2' });
    files.curriculums.plan = ['u0', 'u1', 'u2'];
    await store.refresh();
    expect(store.curriculum.selectedCurriculumUnit?.id).toBe('u2');
    expect(store.curriculum.selectedCurriculum?.units).toHaveLength(3);

    files.curriculums.plan = ['u1'];
    await store.refresh();
    expect(store.curriculum.selectedUnitId).toBe('u1');

    files.curriculums = {};
    await store.refresh();
    expect(store.curriculum.selectedCurriculum).toBeNull();
    expect(store.workspaceMode).toBe('graph');
  });
});

describe('giving up on a question', () => {
  it('saves an incorrect attempt from quizzes and guide practice', async () => {
    const store = await open(demo());
    const saved: unknown[] = [];
    const record = async (...attempt: unknown[]) => {
      saved.push(attempt);
      return {};
    };
    Object.assign(store.backend, { recordQuizAttempt: record, recordPracticeAttempt: record });

    await store.quiz.selectStandaloneQuiz('late');
    store.quiz.startQuizRun();
    await store.quiz.giveUpQuizCard();
    await store.quiz.giveUpQuizCard();
    await store.practice.setPracticeScope('graph');
    await store.practice.startPracticeRun();
    const { id } = store.practice.practiceDeck[0];
    await store.practice.giveUpPracticeCard();

    expect(saved).toEqual([
      ['late', 'y', false],
      [id, 'B', false]
    ]);
  });
});

describe('reading positions', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns to a place on Back, and opens a chosen guide at the top', async () => {
    const store = await open(demo());
    await store.selectGuide('B');
    store.readingPositions.set('B', 400);
    await store.selectGuide('A');
    store.readingPositions.set('A', 90);

    const location = { pathname: '/guide/B', search: '', hash: '' };
    vi.stubGlobal('window', { location });
    await store.handlePopState();
    expect(store.selectedGuideId).toBe('B');
    expect(store.readingPositions.get('B')).toBe(400);

    vi.unstubAllGlobals();
    await store.selectGuide('A');
    expect(store.readingPositions.has('A')).toBe(false);
  });
});

describe('addresses and titles', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says so when a link leads to something that is gone, and corrects the address', async () => {
    const store = await open(demo());
    const replaceState = vi.fn();
    const visit = async (pathname: string) => {
      vi.stubGlobal('window', {
        location: { pathname, search: '', hash: '' },
        history: { replaceState, pushState: vi.fn() }
      });
      await store.handlePopState();
    };

    await visit('/guide/B');
    expect(store.notices.notices).toEqual([]);

    await visit('/guide/Gone');
    expect(store.selectedGuideId).toBe('A');
    expect(store.notices.notices.at(-1)?.text).toContain('The guide "Gone" isn\'t in this graph');
    expect(replaceState.mock.lastCall?.[2]).toContain('/guide/A');

    await visit('/quizzes/gone');
    expect(store.quiz.selectedQuizId).toBe('early');
    expect(store.notices.notices.at(-1)?.text).toContain('The quiz "gone"');
  });

  it('names what is open in the page title', async () => {
    const store = await open(demo());
    expect(store.pageTitle).toBe('Demo');
    store.openGuide('B');
    expect(store.pageTitle).toBe('B · Demo');
    store.openGraphView('map');
    expect(store.pageTitle).toBe('Map · Demo');
    await store.quiz.selectStandaloneQuiz('late');
    store.setWorkspaceMode('quizzes');
    expect(store.pageTitle).toBe('late · Demo');
  });
});
