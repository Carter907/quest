import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QstBackend } from '@qst/ui/backend';
import { StudioLayoutStore } from './layoutStore';
import { StudioCurriculumStore } from './curriculumStore';

function makeStubBackend(): QstBackend {
  return {
    capabilities: { mathliveFontsDir: '/mathlive/fonts' },
    loadGuide: vi.fn(),
    loadAllItems: vi.fn(async () => []),
    loadStandaloneQuiz: vi.fn(),
    loadCurriculum: vi.fn(async (id: string) => ({
      id,
      title: `Track ${id}`,
      subtitle: '',
      description: '',
      profile: '',
      target_outcome: '',
      timeline: '',
      folder_path: '',
      tags: [],
      resources: { primary_spine: [], triage: [] },
      units: [
        {
          id: 'u1',
          title: 'Unit 1',
          goal: '',
          time_budget: '',
          topics: [],
          guides: [],
          quizzes: [],
          readings: [],
          projects: [],
          materials: [],
          done_criteria: [],
          progress: {
            completed: 0,
            total: 0,
            percent: 0,
            readings_completed: 0,
            readings_total: 0,
            projects_completed: 0,
            projects_total: 0,
            criteria_completed: 0,
            criteria_total: 0,
            quizzes_completed: 0,
            quizzes_total: 0,
            guides_available: 0,
            guides_planned: 0,
            quizzes_available: 0,
            quizzes_planned: 0
          }
        }
      ],
      signoff_checklist: [],
      progress: {
        completed: 0,
        total: 0,
        percent: 0,
        signoff_completed: 0,
        signoff_total: 0,
        planned_guides: 0,
        planned_quizzes: 0
      }
    })),
    loadPracticeHistory: vi.fn(async () => ({})),
    recordPracticeAttempt: vi.fn(async () => ({})),
    loadQuizHistory: vi.fn(async () => ({})),
    recordQuizAttempt: vi.fn(async () => ({})),
    loadCurriculumChecks: vi.fn(async () => ({})),
    setCurriculumCheck: vi.fn(async () => ({}))
  };
}

function makeCurriculumStore(backend: QstBackend) {
  return new StudioCurriculumStore({
    backend,
    allItems: [],
    practiceHistory: {},
    quizHistory: {},
    isCompactViewport: false,
    workspaceMode: 'curriculums',
    curriculumSidebarOpen: true,
    curriculumInspectorOpen: true,
    activeCurriculumTab: 'overview',
    graphDir: '/tmp/test',
    setStatusMessage: () => {},
    syncUrl: () => {},
    selectGuide: async () => {},
    selectStandaloneQuiz: async () => {},
    showToast: () => {},
    openNewGuideModal: () => {}
  });
}

describe('Studio MobX store subclasses', () => {
  it('instantiates StudioLayoutStore without MobX makeAutoObservable subclass errors', () => {
    const layout = new StudioLayoutStore({
      storageNamespace: 'test',
      selectedGuideId: '',
      isQuizRunning: () => false,
      onGraphCenterViewChange: () => {}
    });

    layout.setActiveRightTab('questions');
    expect(layout.activeRightTab).toBe('questions');

    layout.showToast('Saved', { tone: 'success', durationMs: 10000 });
    expect(layout.toasts).toHaveLength(1);
    layout.dismissToast(layout.toasts[0].id);
    expect(layout.toasts).toHaveLength(0);
  });

  it('instantiates StudioCurriculumStore and executes overridden selectCurriculum cleanly', async () => {
    const backend = makeStubBackend();
    const store = makeCurriculumStore(backend);

    await store.selectCurriculum('sprint-1', { skipUrlSync: true });
    expect(store.selectedCurriculumId).toBe('sprint-1');
    expect(store.selectedCurriculum?.title).toBe('Track sprint-1');
    expect(store.selectedUnitId).toBe('u1');
  });
});

describe('editing a curriculum while it saves', () => {
  /** Opens a curriculum for editing with saves that wait until the test finishes them. */
  async function openWithPendingSaves() {
    const backend = makeStubBackend();
    const original = await backend.loadCurriculum('sprint-1');
    const pending: { title: string; finish: () => void }[] = [];
    const App = {
      SaveCurriculum: (_dir: string, _id: string, input: any) =>
        new Promise((resolve) => {
          pending.push({
            title: input.title,
            finish: () => resolve({ ...original, title: input.title })
          });
        }),
      ListCurriculums: async () => []
    };
    vi.stubGlobal('window', { go: { main: { App } } });
    const store = makeCurriculumStore(backend);
    await store.selectCurriculum('sprint-1', { skipUrlSync: true });
    store.startEditing();
    const setTitle = (title: string) =>
      store.updateDraft((draft) => {
        draft.title = title;
      });
    return { store, pending, setTitle };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('keeps edits made during the save', async () => {
    const { store, pending, setTitle } = await openWithPendingSaves();
    setTitle('First');
    const save = store.saveDraft();
    setTitle('First and more');
    pending[0].finish();

    expect(await save).toBe(true);
    expect(store.draft?.title).toBe('First and more');
    expect(store.saving).toBe(false);
    expect(store.isDraftDirty).toBe(true);
  });

  it('saves the newer edits when asked to save again', async () => {
    const { store, pending, setTitle } = await openWithPendingSaves();
    setTitle('First');
    const first = store.saveDraft();
    setTitle('Second');
    const second = store.saveDraft();
    expect(pending).toHaveLength(1);

    pending[0].finish();
    expect(await first).toBe(true);
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[1].title).toBe('Second');
    pending[1].finish();
    expect(await second).toBe(true);
    expect(store.isDraftDirty).toBe(false);
  });
});
