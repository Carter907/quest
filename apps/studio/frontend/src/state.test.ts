import { beforeEach, describe, expect, it, vi } from 'vitest';
import { manifestDraftFromGraph } from '@qst/editor/stores/graphHelpers';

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

describe('opening a graph with unsaved curriculum edits', () => {
  beforeEach(() => vi.resetModules());

  it('saves them to the graph they belong to', async () => {
    const detail = { id: 'track', title: 'Track', tags: [], units: [], signoff_checklist: [] };
    const { studio, calls } = await openStudio({
      ListCurriculums: () => [{ id: 'track', title: 'Track' }],
      GetCurriculum: () => detail,
      SaveCurriculum: (_dir: string, _id: string, input: any) => ({ ...detail, title: input.title })
    });
    studio.curriculum.startEditing();
    studio.curriculum.updateDraft((draft) => {
      draft.title = 'Edited';
    });

    await studio.handleLoadGraph('/other');
    const save = calls.find((call) => call.method === 'SaveCurriculum');
    expect(save?.args[0]).toBe('/open');
    expect(save?.args[2].title).toBe('Edited');
    expect(studio.graphDir).toBe('/other');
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

describe('saving a guide automatically', () => {
  beforeEach(() => vi.resetModules());

  /** Opens a guide for editing, backed by files that tests can change or make unwritable. */
  async function openOnDisk() {
    const disk = { files: { Loops: '# Loops', Maps: '# Maps' } as Record<string, string>, full: false };
    const read = (id: string) => ({
      ...GUIDE,
      id,
      body: disk.files[id],
      raw_content: disk.files[id],
      revision: disk.files[id]
    });
    const validation = {
      issues: [{ severity: 'error', guide_id: 'Loops', code: 'x', message: 'Missing prerequisite' }]
    };
    const { studio, calls } = await openStudio({
      GetGuide: (_dir: string, id: string) => read(id),
      SaveGuide: (_dir: string, req: any) => {
        if (disk.full) throw new Error('disk full');
        if (req.base_revision !== disk.files[req.id]) throw new Error('[changed] it changed');
        disk.files[req.id] = (req.raw_mode ? req.raw_content : req.body).replace(/\n$/, '');
        return { saved: true, graph: GRAPH, guide: read(req.id), validation };
      }
    });
    studio.editor.startEditingGuide();
    return { studio, calls, disk, editor: studio.editor };
  }

  it('saves before opening the New Guide dialog, without a prompt', async () => {
    const { studio, disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('edited');
    studio.openNewGuideModal();

    await vi.waitFor(() => expect(studio.showNewGuideModal).toBe(true));
    expect(disk.files.Loops).toBe('edited');
    expect(editor.pendingUnsavedGuard).toBeNull();
    expect(editor.isGuideEditing).toBe(true);
  });

  it('saves before switching guides, including during practice', async () => {
    const { studio, disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('edited');
    await studio.selectGuide('Maps', { preservePractice: true });

    expect(disk.files).toEqual({ Loops: 'edited', Maps: '# Maps' });
    expect(studio.selectedGuide?.id).toBe('Maps');
  });

  it('shows validation pop-ups only for manual saves', async () => {
    const { studio, editor } = await openOnDisk();
    editor.updateGuideDraftBody('one');
    editor.autoSaveGuideDraft();
    await vi.waitFor(() => expect(editor.isGuideDraftDirty).toBe(false));
    expect(studio.statusMessage).toBe('Saved "Loops"');
    expect(studio.layout.toasts).toHaveLength(0);

    editor.updateGuideDraftBody('two');
    await editor.saveGuideDraft();
    expect(studio.layout.toasts).toHaveLength(1);
  });

  it('writes nothing when there are no edits', async () => {
    const { calls, editor } = await openOnDisk();
    editor.autoSaveGuideDraft();
    expect(calls.filter((call) => call.method === 'SaveGuide')).toHaveLength(0);
  });

  it('keeps a final newline in the editor after saving', async () => {
    const { editor } = await openOnDisk();
    editor.updateGuideDraftBody('text\n');
    await editor.flushGuideDraft();
    expect(editor.guideDraft?.body).toBe('text\n');
    expect(editor.isGuideDraftDirty).toBe(false);
  });

  it('prompts when a save fails, then continues once it works', async () => {
    const { studio, disk, editor } = await openOnDisk();
    disk.full = true;
    editor.updateGuideDraftBody('edited');
    await studio.selectGuide('Maps');
    expect(studio.selectedGuideId).toBe('Loops');
    expect(editor.pendingUnsavedGuard).toMatchObject({ reason: 'save-failed', message: 'disk full' });

    await editor.resolveUnsavedGuard('save');
    expect(editor.pendingUnsavedGuard?.reason).toBe('save-failed');
    expect(editor.guideDraft?.body).toBe('edited');

    disk.full = false;
    await editor.resolveUnsavedGuard('save');
    expect(disk.files.Loops).toBe('edited');
    expect(studio.selectedGuideId).toBe('Maps');
  });

  it('keeps the reason for the prompt when focus changes also try to save', async () => {
    const { studio, calls, disk, editor } = await openOnDisk();
    disk.full = true;
    editor.updateGuideDraftBody('edited');
    // Clicking another guide moves focus, switches guides, and then counts as a click.
    editor.autoSaveGuideDraft();
    const switching = studio.selectGuide('Maps');
    editor.autoSaveGuideDraft();
    await switching;

    expect(editor.pendingUnsavedGuard?.message).toBe('disk full');
    await new Promise((resolve) => setTimeout(resolve));
    expect(calls.filter((call) => call.method === 'SaveGuide')).toHaveLength(2);
  });

  it('never replaces an outside change until the user chooses', async () => {
    const { studio, disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('mine');
    disk.files.Loops = 'theirs';
    editor.autoSaveGuideDraft();
    await vi.waitFor(() => expect(editor.guideDraft?.externalConflict).toBe(true));
    expect(disk.files.Loops).toBe('theirs');

    await studio.selectGuide('Maps');
    expect(editor.pendingUnsavedGuard?.reason).toBe('disk-conflict');
    await editor.resolveUnsavedGuard('cancel');

    editor.keepLocalGuideDraft();
    expect(await editor.flushGuideDraft()).toBe(true);
    expect(disk.files.Loops).toBe('mine');
  });

  it('refuses a manual save over an outside change until the user chooses', async () => {
    const { disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('mine');
    disk.files.Loops = 'theirs';

    for (let i = 0; i < 2; i++) {
      expect(await editor.saveGuideDraft()).toBe(false);
      expect(disk.files.Loops).toBe('theirs');
      expect(editor.guideDraft).toMatchObject({ body: 'mine', externalConflict: true });
    }
    editor.keepLocalGuideDraft();
    expect(await editor.saveGuideDraft()).toBe(true);
    expect(disk.files.Loops).toBe('mine');
  });

  it('keeps the edits when the user picks them while leaving, but not over a newer change', async () => {
    const { studio, disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('mine');
    disk.files.Loops = 'theirs';
    await studio.selectGuide('Maps');
    expect(editor.pendingUnsavedGuard?.reason).toBe('disk-conflict');

    disk.files.Loops = 'newer';
    await editor.resolveUnsavedGuard('save');
    expect(disk.files.Loops).toBe('newer');
    expect(editor.pendingUnsavedGuard?.reason).toBe('disk-conflict');

    await editor.resolveUnsavedGuard('save');
    expect(disk.files.Loops).toBe('mine');
    expect(studio.selectedGuideId).toBe('Maps');
  });

  it('saves when only the line endings changed on disk', async () => {
    const { disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('one\ntwo');
    await editor.saveGuideDraft();
    editor.updateGuideDraftBody('mine');
    disk.files.Loops = 'one\r\ntwo';
    expect(await editor.saveGuideDraft()).toBe(true);
    expect(disk.files.Loops).toBe('mine');
  });

  it('does not change links over an outside change', async () => {
    const { studio, disk } = await openOnDisk();
    await expect(
      studio.mutateGuideEdges('Maps', (detail) => {
        disk.files.Maps = 'theirs';
        return { prerequisites: ['Loops'], sub_guides: detail.sub_guides };
      })
    ).rejects.toThrow('it changed');
    expect(disk.files.Maps).toBe('theirs');
  });

  it('shows the disk version when the user picks it while leaving', async () => {
    const { studio, disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('mine');
    disk.files.Loops = 'theirs';
    editor.exitGuideEditMode();
    await vi.waitFor(() => expect(editor.pendingUnsavedGuard?.reason).toBe('disk-conflict'));

    await editor.resolveUnsavedGuard('discard');
    expect(studio.selectedGuide?.body).toBe('theirs');
    expect(disk.files.Loops).toBe('theirs');
    expect(editor.isGuideEditing).toBe(false);
  });

  it('reverts to the version from when editing started', async () => {
    const { disk, editor } = await openOnDisk();
    expect(editor.canRevertGuideDraft).toBe(false);
    for (const body of ['one', 'two']) {
      editor.updateGuideDraftBody(body);
      await editor.flushGuideDraft();
    }
    editor.updateGuideDraftBody('three');

    expect(await editor.revertGuideDraft()).toBe(true);
    expect(disk.files.Loops).toBe('# Loops');
    expect(editor.guideDraft?.body).toBe('# Loops');
    expect(editor.canRevertGuideDraft).toBe(false);
  });

  it('does not revert over an outside change', async () => {
    const { disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('mine');
    disk.files.Loops = 'theirs';
    expect(await editor.revertGuideDraft()).toBe(false);
    expect(disk.files.Loops).toBe('theirs');
    expect(editor.guideDraft?.body).toBe('mine');
  });

  it('saves before quitting', async () => {
    const { calls, disk, editor } = await openOnDisk();
    editor.updateGuideDraftBody('edited');
    editor.handleWindowCloseRequested();
    await vi.waitFor(() => expect(calls.at(-1)?.method).toBe('ConfirmClose'));
    expect(disk.files.Loops).toBe('edited');
  });

  it('saves raw edits when switching back to the structured editor', async () => {
    const { disk, editor } = await openOnDisk();
    editor.toggleGuideRawMode();
    editor.updateGuideDraftRawContent('raw edit');
    editor.toggleGuideRawMode();
    await vi.waitFor(() => expect(editor.guideDraft?.rawMode).toBe(false));
    expect(disk.files.Loops).toBe('raw edit');
    expect(editor.guideDraft?.body).toBe('raw edit');
    expect(editor.canRevertGuideDraft).toBe(true);
  });
});

describe('saving graph settings', () => {
  beforeEach(() => vi.resetModules());

  it('refuses to replace newer settings, and loads them', async () => {
    let manifest = { ...GRAPH, title: '/open', manifest_revision: 'r1' };
    const { studio } = await openStudio({
      LoadGraph: () => manifest,
      UpdateManifest: (_dir: string, { base_revision, ...input }: any) => {
        if (base_revision !== manifest.manifest_revision) throw new Error('[changed] it changed');
        manifest = { ...manifest, ...input, manifest_revision: 'r3' };
        return { saved: true, graph: manifest, validation: { issues: [] } };
      }
    });
    const draft = (title: string) => ({ ...manifestDraftFromGraph(studio.graph!), title });
    const opened = studio.graph!.manifest_revision;
    manifest = { ...manifest, title: 'Theirs', manifest_revision: 'r2' };

    await expect(studio.updateManifest(draft('Mine'), opened)).rejects.toThrow('it changed');
    expect(manifest.title).toBe('Theirs');
    expect(studio.graph).toMatchObject({ title: 'Theirs', manifest_revision: 'r2' });

    await studio.updateManifest(draft('Mine'), 'r2');
    expect(manifest.title).toBe('Mine');
    expect(studio.graph?.manifest_revision).toBe('r3');
  });
});
