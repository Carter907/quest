import { reaction } from 'mobx';
import { describe, expect, it } from 'vitest';
import { buildRouteUrl, parseRoute } from '@qst/ui/stores/viewer/router';
import type { StudioClient } from '@qst/editor/studioClient';
import { StudioStore } from '@qst/editor/stores/studioStore';
import { currentRoute, leaveEditor, openRoute } from './studioRoute';

const guide = (id: string) => ({ id, scope: 'concept', body: 'a\nb\nc', prerequisites: [] });
const units = [{ id: 'u1' }, { id: 'u2' }].map((u) => ({ ...u, title: u.id, progress: {} }));
const course = (id: string) => ({ id, title: id, units, resources: {}, signoff_checklist: [] });

/** Opens a graph with two guides, quizzes and curriculums. */
async function openGraph(): Promise<StudioStore> {
  const answers: Record<string, unknown> = {
    loadGraph: { title: 'Demo', scopes: ['concept'], tours: [], guides: ['A', 'B/C'].map(guide) },
    listStandaloneQuizzes: [{ id: 'q1' }, { id: 'q2' }],
    listCurriculums: ['c1', 'c2'].map(course),
    getPracticeHistory: {},
    getQuizPracticeHistory: {},
    getCurriculumChecks: {},
    validateGraph: { valid: true, issues: [] },
    getGraphStats: {}
  };
  const byId: Record<string, (id: string) => unknown> = {
    getGuide: guide,
    getStandaloneQuiz: (id) => ({ id, items: [] }),
    getCurriculum: course
  };
  const client = new Proxy({} as StudioClient, {
    get: (_, name: string) => async (_dir: string, id: string) =>
      byId[name]?.(id) ?? answers[name] ?? []
  });
  const store = new StudioStore(client);
  await store.handleLoadGraph('demo');
  return store;
}

const open = async (url: string) => {
  const store = await openGraph();
  const [path, search = ''] = url.split('?');
  await openRoute(store, parseRoute(path, search));
  return store;
};

describe('addresses in the editor', () => {
  it('opens what the address points to, and gives the same address back', async () => {
    for (const url of [
      '/guide/B%2FC',
      '/guide/B%2FC?lines=2-3',
      '/guide/B%2FC?view=map',
      '/quizzes/q2',
      '/curriculums/c2?unit=u2'
    ]) {
      expect(buildRouteUrl(currentRoute(await open(url)))).toBe(url);
    }
  });

  it('opens the first item if the address names none, or one that is gone', async () => {
    for (const [url, opened] of [
      ['/', '/guide/A'],
      ['/guide/Gone', '/guide/A'],
      ['/quizzes/gone', '/quizzes/q1'],
      ['/curriculums/gone?unit=u2', '/curriculums/c1?unit=u1']
    ]) {
      expect(buildRouteUrl(currentRoute(await open(url)))).toBe(opened);
    }
  });
});

describe('leaving the editor', () => {
  it('waits until discarded edits no longer count as unsaved', async () => {
    const store = await openGraph();
    store.editor.startEditingGuide();
    let warning = false;
    reaction(
      () => store.editor.isGuideDraftDirty,
      (dirty) => {
        warning = dirty;
      }
    );
    store.editor.updateGuideDraftBody('Mine');
    store.editor.guideDraft!.externalConflict = true;
    expect(warning).toBe(true);

    const left: boolean[] = [];
    await leaveEditor(store, () => left.push(warning));
    expect(left).toEqual([]);
    await store.editor.resolveUnsavedGuard('discard');
    expect(left).toEqual([false]);
  });
});
