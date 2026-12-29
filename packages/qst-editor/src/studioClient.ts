import type { DictationClient } from '@qst/ui/stores/dictationStore';
import type { curriculum, graph, practice, quiz, quizzes, workspace } from './models';

/** The parts of an open graph that changed outside the editor. */
export interface WorkspaceChangeFlags {
  graph?: boolean;
  items?: boolean;
  quizzes?: boolean;
  curriculums?: boolean;
}

/** What went wrong, ready to show. */
export function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** A save was refused because the file changed after the version it was based on was read. */
export class ChangedError extends Error {}

/**
 * Everything the editor asks of the app that shows it. Only an implementation of this may use the app's own API.
 * `dir` is the graph's folder, or the name that stands in for it.
 *
 * Saving a guide, curriculum, question or graph's settings, or deleting a question, takes the revision that the user saw,
 * and throws `ChangedError` if that is no longer the version on disk.
 */
export interface StudioClient {
  // Graphs
  loadGraph(dir: string): Promise<graph.GraphDTO>;
  updateManifest(
    dir: string,
    input: graph.ManifestInputDTO
  ): Promise<graph.GraphMutationResultDTO>;
  validateGraph(dir: string): Promise<graph.ValidationResultDTO>;
  getGraphStats(dir: string): Promise<graph.GraphStatsDTO>;
  /** Reports changes made to the open graph by other programs. Returns a function that stops it. */
  onWorkspaceChanged(listener: (changes?: WorkspaceChangeFlags) => void): () => void;

  // Guides
  getGuide(dir: string, guideId: string): Promise<graph.GuideDetailDTO>;
  getLearningPath(dir: string, guideId: string): Promise<string[]>;
  listGuideFolders(dir: string): Promise<string[]>;
  createGuide(dir: string, req: graph.CreateGuideRequest): Promise<graph.GraphMutationResultDTO>;
  saveGuide(dir: string, req: graph.SaveGuideRequest): Promise<graph.GraphMutationResultDTO>;
  moveGuide(
    dir: string,
    guideId: string,
    targetFolder: string
  ): Promise<graph.GraphMutationResultDTO>;
  previewRenameGuide(
    dir: string,
    oldId: string,
    newId: string
  ): Promise<workspace.ImpactPreviewDTO>;
  renameGuide(dir: string, oldId: string, newId: string): Promise<graph.GraphMutationResultDTO>;
  previewDeleteGuide(
    dir: string,
    guideId: string,
    unlinkReferences: boolean
  ): Promise<workspace.ImpactPreviewDTO>;
  deleteGuide(
    dir: string,
    guideId: string,
    opts: workspace.DeleteGuideOptions
  ): Promise<graph.GraphMutationResultDTO>;

  // Questions and quizzes
  /** Returns one guide's questions, or every question if `guideId` is empty. */
  getQuizItems(dir: string, guideId: string): Promise<quiz.EditableItem[]>;
  /** Returns the question's new revision. An empty `baseRevision` creates a question. */
  saveQuizItem(dir: string, item: quiz.QuizItemDTO, baseRevision: string): Promise<string>;
  deleteQuizItem(dir: string, itemId: string, baseRevision: string): Promise<void>;
  listStandaloneQuizzes(dir: string): Promise<quizzes.StandaloneQuizSummaryDTO[]>;
  getStandaloneQuiz(dir: string, quizId: string): Promise<quizzes.StandaloneQuizDetailDTO>;

  // Curriculums
  listCurriculums(dir: string): Promise<curriculum.CurriculumSummaryDTO[]>;
  getCurriculum(dir: string, curriculumId: string): Promise<curriculum.CurriculumDetailDTO>;
  createCurriculum(
    dir: string,
    req: curriculum.CreateCurriculumRequest
  ): Promise<curriculum.CurriculumDetailDTO>;
  saveCurriculum(
    dir: string,
    curriculumId: string,
    input: curriculum.CurriculumInputDTO
  ): Promise<curriculum.CurriculumDetailDTO>;
  renameCurriculum(
    dir: string,
    oldId: string,
    newId: string
  ): Promise<curriculum.RenameCurriculumResultDTO>;
  moveCurriculum(
    dir: string,
    curriculumId: string,
    targetFolder: string
  ): Promise<curriculum.CurriculumDetailDTO>;
  duplicateCurriculum(
    dir: string,
    sourceId: string,
    newId: string,
    newTitle: string,
    targetFolder: string
  ): Promise<curriculum.CurriculumDetailDTO>;
  deleteCurriculum(
    dir: string,
    curriculumId: string
  ): Promise<curriculum.DeleteCurriculumResultDTO>;

  // Progress
  getPracticeHistory(dir: string): Promise<Record<string, practice.PracticeRecordDTO>>;
  recordPracticeAttempt(
    dir: string,
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<void>;
  getQuizPracticeHistory(dir: string): Promise<Record<string, practice.QuizPracticeRecordDTO>>;
  recordQuizAttempt(dir: string, quizId: string, itemId: string, correct: boolean): Promise<void>;
  /** Returns the keys of everything ticked off by hand. */
  getCurriculumChecks(dir: string): Promise<Record<string, boolean>>;
  setCurriculumCheck(
    dir: string,
    key: string,
    completed: boolean
  ): Promise<Record<string, boolean>>;
  getCurriculumCheckCount(dir: string, curriculumId: string): Promise<number>;
  /** Clears a curriculum's checkmarks and returns how many there were. */
  resetCurriculumProgress(dir: string, curriculumId: string): Promise<number>;

  // Files, links and the page
  /** Where the page loads MathLive's fonts from. */
  readonly mathliveFontsDir: string;
  /** Maps an image reference in a file of `sourceDir` to a URL the page can load. */
  resolveImageUrl(src: string, sourceDir: string, dir: string): string;
  openWorkspaceMaterial(dir: string, path: string): Promise<void>;
  openExternalUrl(url: string): Promise<void>;
  /** While there are unsaved changes, warns before the page closes. */
  setHasUnsavedChanges(dirty: boolean): void;

  /** Null where dictation isn't available. */
  readonly dictation: DictationClient | null;
}
