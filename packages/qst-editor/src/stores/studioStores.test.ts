import { describe, expect, it, vi } from 'vitest';
import type { QstBackend } from '@qst/ui/backend';
import { ChangedError, type StudioClient } from '../studioClient';
import { StudioLayoutStore } from './layoutStore';
import { StudioCurriculumStore, type StudioCurriculumStoreHost } from './curriculumStore';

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

function makeCurriculumStore(backend: QstBackend, host: Partial<StudioCurriculumStoreHost> = {}) {
  return new StudioCurriculumStore({
    client: {} as StudioClient,
    backend,
    allItems: [],
    practiceHistory: {},
    standaloneQuizzes: [],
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
    openNewGuideModal: () => {},
    onCurriculumsMutated: () => {},
    ...host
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
    const client = {
      saveCurriculum: (_dir: string, _id: string, input: any) =>
        new Promise((resolve) => {
          pending.push({
            title: input.title,
            finish: () => resolve({ ...original, title: input.title })
          });
        }),
      listCurriculums: async () => []
    };
    const store = makeCurriculumStore(backend, { client: client as unknown as StudioClient });
    await store.selectCurriculum('sprint-1', { skipUrlSync: true });
    store.startEditing();
    const setTitle = (title: string) =>
      store.updateDraft((draft) => {
        draft.title = title;
      });
    return { store, pending, setTitle };
  }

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

describe('saving a curriculum automatically', () => {
  /** Opens a curriculum for editing, backed by files that tests can change or make unwritable. */
  async function openOnDisk() {
    const backend = makeStubBackend();
    const files: Record<string, any> = {
      one: await backend.loadCurriculum('one'),
      two: await backend.loadCurriculum('two')
    };
    for (const id in files) files[id].revision = `opened ${id}`;
    const disk = { files, full: false, writes: 0 };
    backend.loadCurriculum = async (id) => structuredClone(files[id]);
    const client = {
      saveCurriculum: async (_dir: string, id: string, input: any) => {
        if (disk.full) throw new Error('disk full');
        if (input.base_revision !== files[id].revision) throw new ChangedError('it changed');
        disk.writes++;
        files[id] = { ...files[id], title: input.title, revision: `saved ${disk.writes}` };
        return structuredClone(files[id]);
      },
      listCurriculums: async () => Object.values(files).map(({ id, title }) => ({ id, title }))
    };
    const showToast = vi.fn();
    const onCurriculumsMutated = vi.fn();
    const store = makeCurriculumStore(backend, {
      client: client as unknown as StudioClient,
      showToast,
      onCurriculumsMutated
    });
    await store.selectCurriculum('one', { skipUrlSync: true });
    store.startEditing();
    const setTitle = (title: string) =>
      store.updateDraft((draft) => {
        draft.title = title;
      });
    const changeOutside = (title: string) => {
      files.one = { ...files.one, title, revision: `outside ${title}` };
    };
    return { store, disk, showToast, onCurriculumsMutated, setTitle, changeOutside };
  }

  it('saves before switching curriculums, without a prompt or pop-up', async () => {
    const { store, disk, showToast, setTitle } = await openOnDisk();
    setTitle('Edited');
    await store.selectCurriculum('two');

    expect(disk.files.one.title).toBe('Edited');
    expect(store.selectedCurriculumId).toBe('two');
    expect(store.pendingUnsavedGuard).toBeNull();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('has the graph checked again after a save, but not after a failed one', async () => {
    const { store, disk, onCurriculumsMutated, setTitle } = await openOnDisk();
    disk.full = true;
    setTitle('Edited');
    expect(await store.saveDraft()).toBe(false);
    expect(onCurriculumsMutated).not.toHaveBeenCalled();

    disk.full = false;
    expect(await store.saveDraft()).toBe(true);
    expect(onCurriculumsMutated).toHaveBeenCalledOnce();
  });

  it('writes nothing when there are no edits', async () => {
    const { store, disk } = await openOnDisk();
    store.autoSaveDraft();
    await store.flushDraft();
    expect(disk.writes).toBe(0);
  });

  it('keeps spaces that saving trims', async () => {
    const { store, disk, setTitle } = await openOnDisk();
    setTitle('Edited ');
    await store.flushDraft();
    expect(disk.files.one.title).toBe('Edited');
    expect(store.draft?.title).toBe('Edited ');
    expect(store.isDraftDirty).toBe(false);
  });

  it('prompts with the reason when a save fails, then continues once it works', async () => {
    const { store, disk, setTitle } = await openOnDisk();
    setTitle('');
    store.exitEditMode();
    await vi.waitFor(() => expect(store.pendingUnsavedGuard?.reason).toBe('save-failed'));
    expect(store.pendingUnsavedGuard?.message).toBe('Curriculum title cannot be empty.');
    store.cancelUnsavedGuard();

    disk.full = true;
    setTitle('Edited');
    await store.selectCurriculum('two');
    expect(store.pendingUnsavedGuard?.message).toBe('disk full');
    await store.saveAndProceedUnsavedGuard();
    expect(store.pendingUnsavedGuard?.message).toBe('disk full');
    expect(store.draft?.title).toBe('Edited');

    disk.full = false;
    await store.saveAndProceedUnsavedGuard();
    expect(store.pendingUnsavedGuard).toBeNull();
    expect(disk.files.one.title).toBe('Edited');
    expect(store.selectedCurriculumId).toBe('two');
  });

  it('never replaces an outside change until the user chooses', async () => {
    const { store, disk, setTitle, changeOutside } = await openOnDisk();
    setTitle('Mine');
    changeOutside('Theirs');
    store.autoSaveDraft();
    await vi.waitFor(() => expect(store.externalConflict).toBe(true));
    await store.selectCurriculum('two');
    expect(store.pendingUnsavedGuard?.reason).toBe('disk-conflict');
    expect(disk.writes).toBe(0);
    store.cancelUnsavedGuard();

    store.keepLocalDraft();
    expect(await store.flushDraft()).toBe(true);
    expect(disk.files.one.title).toBe('Mine');
  });

  it('refuses a manual save over an outside change until the user chooses', async () => {
    const { store, disk, showToast, setTitle, changeOutside } = await openOnDisk();
    setTitle('Mine');
    changeOutside('Theirs');
    for (let i = 0; i < 2; i++) {
      expect(await store.saveDraft()).toBe(false);
      expect(disk.files.one.title).toBe('Theirs');
      expect(store.draft?.title).toBe('Mine');
      expect(store.externalConflict).toBe(true);
    }
    expect(showToast).not.toHaveBeenCalled();

    store.keepLocalDraft();
    expect(await store.saveDraft()).toBe(true);
    expect(disk.files.one.title).toBe('Mine');
  });

  it('keeps the edits when the user picks them while leaving, but not over a newer change', async () => {
    const { store, disk, setTitle, changeOutside } = await openOnDisk();
    setTitle('Mine');
    changeOutside('Theirs');
    await store.selectCurriculum('two');
    expect(store.pendingUnsavedGuard?.reason).toBe('disk-conflict');

    changeOutside('Newer');
    await store.saveAndProceedUnsavedGuard();
    expect(disk.files.one.title).toBe('Newer');
    expect(store.pendingUnsavedGuard?.reason).toBe('disk-conflict');

    await store.saveAndProceedUnsavedGuard();
    expect(disk.files.one.title).toBe('Mine');
    expect(store.selectedCurriculumId).toBe('two');
  });

  it('saves when only the formatting changed on disk', async () => {
    const { store, disk, setTitle, changeOutside } = await openOnDisk();
    setTitle('Mine');
    changeOutside('Track one');
    expect(await store.saveDraft()).toBe(true);
    expect(disk.files.one.title).toBe('Mine');
  });

  it('notices an outside change when the workspace refreshes', async () => {
    const { store, setTitle, changeOutside } = await openOnDisk();
    changeOutside('Theirs');
    await store.refreshInPlace();
    expect(store.draft?.title).toBe('Theirs');
    expect(store.canRevertDraft).toBe(false);

    setTitle('Mine');
    await store.refreshInPlace();
    expect(store.externalConflict).toBe(false);
    changeOutside('Theirs again');
    await store.refreshInPlace();
    expect(store.externalConflict).toBe(true);
    expect(store.draft?.title).toBe('Mine');

    store.reloadDraftFromDisk();
    expect(store.draft?.title).toBe('Theirs again');
    expect(store.isDraftDirty).toBe(false);
  });

  it('reverts to the version from when editing started', async () => {
    const { store, disk, setTitle } = await openOnDisk();
    expect(store.canRevertDraft).toBe(false);
    for (const title of ['A', 'B']) {
      setTitle(title);
      await store.flushDraft();
    }
    setTitle('');

    expect(await store.revertDraft()).toBe(true);
    expect(disk.files.one.title).toBe('Track one');
    expect(store.draft?.title).toBe('Track one');
    expect(store.canRevertDraft).toBe(false);
  });
});
