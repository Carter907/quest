import { encodePath, resolveImagePath } from '@qst/ui/imagePaths';
import type { curriculum, graph, practice, quiz, quizzes, workspace } from '@qst/editor/models';
import {
  ChangedError,
  type StudioClient,
  type WorkspaceChangeFlags
} from '@qst/editor/studioClient';
import { ApiError, GraphApi } from './api';
import { dictation } from './dictation';
import { watchGraph } from './liveUpdates';

function onLibraryPage(): Promise<never> {
  return Promise.reject(new Error('Open and create graphs from the library page.'));
}

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
}

/** Reads and edits one graph through `quest serve`. The graph's name stands in for its folder. */
export class ServerClient implements StudioClient {
  readonly mathliveFontsDir = '/assets/mathlive/fonts';
  readonly dictation = dictation;

  private readonly api: GraphApi;
  private readonly editing = new Set<Promise<unknown>>();
  /** For each version of the graph that this page edited, the version its edit made. */
  private readonly ownEdits = new Map<string, string>();
  /** Makes the browser load images again after they change. */
  private imageVersion = '';

  constructor(library: string, name: string) {
    this.api = new GraphApi(library, name);
  }

  // --- Graphs ---

  getRecentGraphs(): Promise<string[]> {
    return Promise.resolve([]); // the library page lists every graph
  }

  selectGraphDirectory(): Promise<string> {
    return onLibraryPage();
  }

  selectParentDirectory(): Promise<string> {
    return onLibraryPage();
  }

  createGraphWorkspace(): Promise<graph.GraphMutationResultDTO> {
    return onLibraryPage();
  }

  loadGraph(): Promise<graph.GraphDTO> {
    return this.api.get('/manifest');
  }

  updateManifest(
    _dir: string,
    input: graph.ManifestInputDTO
  ): Promise<graph.GraphMutationResultDTO> {
    return this.edit('PUT', '/manifest', input);
  }

  validateGraph(): Promise<graph.ValidationResultDTO> {
    return this.api.get('/problems');
  }

  getGraphStats(): Promise<graph.GraphStatsDTO> {
    return this.api.get('/stats');
  }

  onWorkspaceChanged(listener: (changes?: WorkspaceChangeFlags) => void): () => void {
    return watchGraph(this.api.changesUrl(), async (now, before) => {
      // The page already shows its own edits. Wait for any that are being saved, to know their versions.
      await Promise.allSettled(this.editing);
      if (this.isOwnEdit(before.files, now.files)) return;
      if (now.images !== before.images) this.imageVersion = now.images;
      listener();
    });
  }

  /** Whether this page's edits alone lead from one version to the other. */
  private isOwnEdit(before: string, now: string): boolean {
    let version: string | undefined = before;
    while (version && version !== now) version = this.ownEdits.get(version);
    return version === now;
  }

  // --- Guides ---

  getGuide(_dir: string, guideId: string): Promise<graph.GuideDetailDTO> {
    return this.api.get(guidePath(guideId));
  }

  getLearningPath(_dir: string, guideId: string): Promise<string[]> {
    return this.api.get(`${guidePath(guideId)}/learning-path`);
  }

  listGuideFolders(): Promise<string[]> {
    return this.api.get('/folders');
  }

  createGuide(_dir: string, req: graph.CreateGuideRequest): Promise<graph.GraphMutationResultDTO> {
    return this.edit('POST', '/guides', req);
  }

  saveGuide(_dir: string, req: graph.SaveGuideRequest): Promise<graph.GraphMutationResultDTO> {
    return this.edit('PUT', guidePath(req.id), req);
  }

  moveGuide(
    _dir: string,
    guideId: string,
    folder: string
  ): Promise<graph.GraphMutationResultDTO> {
    return this.edit('POST', `${guidePath(guideId)}/move`, { folder });
  }

  previewRenameGuide(
    _dir: string,
    oldId: string,
    newId: string
  ): Promise<workspace.ImpactPreviewDTO> {
    return this.api.get(`${guidePath(oldId)}/rename?to=${encodeURIComponent(newId)}`);
  }

  renameGuide(_dir: string, oldId: string, to: string): Promise<graph.GraphMutationResultDTO> {
    return this.edit('POST', `${guidePath(oldId)}/rename`, { to });
  }

  previewDeleteGuide(
    _dir: string,
    guideId: string,
    unlinkReferences: boolean
  ): Promise<workspace.ImpactPreviewDTO> {
    return this.api.get(`${guidePath(guideId)}/delete?unlink=${unlinkReferences}`);
  }

  deleteGuide(
    _dir: string,
    guideId: string,
    opts: workspace.DeleteGuideOptions
  ): Promise<graph.GraphMutationResultDTO> {
    return this.edit('POST', `${guidePath(guideId)}/delete`, opts);
  }

  // --- Questions and quizzes ---

  getQuizItems(_dir: string, guideId: string): Promise<quiz.EditableItem[]> {
    return this.api.get(guideId ? `/questions?guide=${encodeURIComponent(guideId)}` : '/questions');
  }

  async saveQuizItem(
    _dir: string,
    question: quiz.QuizItemDTO,
    baseRevision: string
  ): Promise<string> {
    const saved = await (baseRevision
      ? this.edit<SavedQuestion>('PUT', questionPath(question.id), {
          question,
          base_revision: baseRevision
        })
      : this.edit<SavedQuestion>('POST', '/questions', question));
    return saved.revision;
  }

  async deleteQuizItem(_dir: string, itemId: string, baseRevision: string): Promise<void> {
    await this.edit('POST', `${questionPath(itemId)}/delete`, { base_revision: baseRevision });
  }

  listStandaloneQuizzes(): Promise<quizzes.StandaloneQuizSummaryDTO[]> {
    return this.api.get('/quizzes');
  }

  getStandaloneQuiz(_dir: string, quizId: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    return this.api.quiz(quizId);
  }

  // --- Curriculums ---

  listCurriculums(): Promise<curriculum.CurriculumSummaryDTO[]> {
    return this.api.get('/curriculums');
  }

  getCurriculum(_dir: string, curriculumId: string): Promise<curriculum.CurriculumDetailDTO> {
    return this.api.get(curriculumPath(curriculumId));
  }

  createCurriculum(
    _dir: string,
    req: curriculum.CreateCurriculumRequest
  ): Promise<curriculum.CurriculumDetailDTO> {
    return this.edit('POST', '/curriculums', req);
  }

  saveCurriculum(
    _dir: string,
    curriculumId: string,
    input: curriculum.CurriculumInputDTO
  ): Promise<curriculum.CurriculumDetailDTO> {
    return this.edit('PUT', curriculumPath(curriculumId), input);
  }

  renameCurriculum(
    _dir: string,
    oldId: string,
    to: string
  ): Promise<curriculum.RenameCurriculumResultDTO> {
    return this.edit('POST', `${curriculumPath(oldId)}/rename`, { to });
  }

  moveCurriculum(
    _dir: string,
    curriculumId: string,
    folder: string
  ): Promise<curriculum.CurriculumDetailDTO> {
    return this.edit('POST', `${curriculumPath(curriculumId)}/move`, { folder });
  }

  duplicateCurriculum(
    _dir: string,
    sourceId: string,
    to: string,
    title: string,
    folder: string
  ): Promise<curriculum.CurriculumDetailDTO> {
    return this.edit('POST', `${curriculumPath(sourceId)}/duplicate`, { to, title, folder });
  }

  deleteCurriculum(
    _dir: string,
    curriculumId: string
  ): Promise<curriculum.DeleteCurriculumResultDTO> {
    return this.edit('POST', `${curriculumPath(curriculumId)}/delete`, {});
  }

  // --- Progress ---

  async getPracticeHistory(): Promise<Record<string, practice.PracticeRecordDTO>> {
    return (await this.api.progress()).practice;
  }

  async recordPracticeAttempt(
    _dir: string,
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<void> {
    await this.api.saveProgress('practice', { item_id: itemId, guide_id: guideId, correct });
  }

  async getQuizPracticeHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    return (await this.api.progress()).quizzes;
  }

  async recordQuizAttempt(
    _dir: string,
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<void> {
    await this.api.saveProgress('quizzes', { quiz_id: quizId, item_id: itemId, correct });
  }

  async getCurriculumChecks(): Promise<Record<string, boolean>> {
    return (await this.api.progress()).curriculum_checks;
  }

  async setCurriculumCheck(
    _dir: string,
    key: string,
    completed: boolean
  ): Promise<Record<string, boolean>> {
    const change = { check_key: key, completed };
    return (await this.api.saveProgress('curriculums', change)).curriculum_checks;
  }

  async getCurriculumCheckCount(_dir: string, curriculumId: string): Promise<number> {
    const checks = Object.keys(await this.getCurriculumChecks());
    return checks.filter((key) => key.startsWith(`${curriculumId}::`)).length;
  }

  async resetCurriculumProgress(_dir: string, curriculumId: string): Promise<number> {
    const path = `${curriculumPath(curriculumId)}/reset`;
    return (await this.edit<{ cleared_checks: number }>('POST', path, {})).cleared_checks;
  }

  // --- Files, links and the window ---

  resolveImageUrl(src: string, sourceDir: string): string {
    const query = this.imageVersion && `?v=${encodeURIComponent(this.imageVersion)}`;
    return resolveImagePath(src, sourceDir, (path) => this.api.imageUrl(path) + query);
  }

  async openWorkspaceMaterial(_dir: string, path: string): Promise<void> {
    window.open(this.api.materialUrl(encodePath(path)), '_blank', 'noopener');
  }

  async openExternalUrl(url: string): Promise<void> {
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  setNativeTheme() {}

  async setHasUnsavedChanges(dirty: boolean): Promise<void> {
    if (dirty) window.addEventListener('beforeunload', warnBeforeLeaving);
    else window.removeEventListener('beforeunload', warnBeforeLeaving);
  }

  // The browser closes the page itself, after the warning above.

  onCloseRequested(): () => void {
    return () => {};
  }

  confirmClose(): Promise<void> {
    return Promise.resolve();
  }

  private async edit<T>(method: 'POST' | 'PUT', path: string, body: object): Promise<T> {
    const sent = this.api.edit<T>(method, path, body);
    this.editing.add(sent);
    try {
      const { result, before, after } = await sent;
      if (before !== after) this.ownEdits.set(before, after);
      return result;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) throw new ChangedError(err.message);
      throw err;
    } finally {
      this.editing.delete(sent);
    }
  }
}

interface SavedQuestion {
  revision: string;
}

function questionPath(id: string): string {
  return `/questions/${encodeURIComponent(id)}`;
}

function curriculumPath(id: string): string {
  return `/curriculums/${encodeURIComponent(id)}`;
}

function guidePath(id: string): string {
  return `/guides/${encodeURIComponent(id)}`;
}
