import { runInAction } from 'mobx';
import { normalizeRanges } from '@qst/ui/stores/segments';
import type { AppRoute } from '@qst/ui/stores/viewer/router';
import type { StudioStore } from '@qst/editor/stores/studioStore';

/** What the editor shows, in the form that the reader keeps in its address. */
export function currentRoute(store: StudioStore): AppRoute {
  if (store.workspaceMode === 'curriculums') {
    return {
      mode: 'curriculums',
      curriculumId: store.curriculum.selectedCurriculumId || undefined,
      unitId: store.curriculum.selectedUnitId || undefined
    };
  }
  if (store.workspaceMode === 'quizzes') {
    return { mode: 'quizzes', quizId: store.quiz.selectedQuizId || undefined };
  }
  return {
    mode: 'graph',
    guideId: store.selectedGuideId || undefined,
    lines: store.selectedRanges.length > 0 ? store.selectedRanges : undefined,
    view: store.graphCenterView === 'map' ? 'map' : undefined
  };
}

/** Shows what an address points to, once the graph is open. Anything that no longer exists is skipped. */
export async function openRoute(store: StudioStore, route: AppRoute): Promise<void> {
  const has = (items: readonly { id: string }[] | undefined, id: string | undefined): id is string =>
    Boolean(id && items?.some((item) => item.id === id));

  if (route.mode === 'curriculums') {
    if (has(store.curriculum.curriculums, route.curriculumId)) {
      await store.curriculum.selectCurriculum(route.curriculumId, { unitId: route.unitId });
    }
    store.setWorkspaceMode('curriculums');
  } else if (route.mode === 'quizzes') {
    if (has(store.quiz.standaloneQuizzes, route.quizId)) {
      await store.quiz.selectStandaloneQuiz(route.quizId);
    }
    store.setWorkspaceMode('quizzes');
  } else if (route.mode === 'graph') {
    store.setGraphCenterView(route.view ?? 'reader');
    if (!has(store.graph?.guides, route.guideId)) return;
    await store.selectGuide(route.guideId);
    runInAction(() => {
      store.selectedRanges = normalizeRanges(route.lines ?? [], store.guideBodyLines.length);
    });
  }
}

/** Saves edits, then leaves. Asks first if some can't be saved. */
export function leaveEditor(store: StudioStore, leave: () => void): Promise<void> {
  return store.runAfterSaving('leave the editor', async () => {
    // Discarding edits calls this before MobX reports that none are left, and until then the
    // browser would ask about them again.
    await Promise.resolve();
    leave();
  });
}
