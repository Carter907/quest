import type { ThemeMode } from '@qst/ui/stores/types';
import * as app from '../../wailsjs/go/main/App.js';
import * as wails from '../../wailsjs/go/models';
import {
  BrowserOpenURL,
  EventsOn,
  WindowSetDarkTheme,
  WindowSetLightTheme
} from '../../wailsjs/runtime/runtime.js';
import type { DictationClient } from '@qst/ui/stores/dictationStore';
import type { curriculum, graph, practice, quiz, quizzes, workspace } from '@qst/editor/models';
import {
  ChangedError,
  type StudioClient,
  type WorkspaceChangeFlags
} from '@qst/editor/studioClient';
import { resolveWorkspaceImageUrl } from './workspaceMedia';

/** Reports whether the page runs in Studio's window, rather than a plain browser or a test. */
function hasMethod(name: keyof typeof app): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).go?.main?.App?.[name]);
}

function onEvent(name: string, listener: (payload: any) => void): () => void {
  if (typeof window === 'undefined' || !(window as any).runtime) return () => {};
  return EventsOn(name, listener);
}

/** Go names two of a record's fields differently from @qst/ui. */
function toRecord<T extends { correct: number; last_practiced_at: string }>(record: T) {
  const { correct, last_practiced_at, ...rest } = record;
  return { ...rest, correct_count: correct, last_attempted_at: last_practiced_at };
}

function mapValues<T, U>(values: Record<string, T> | null, map: (value: T) => U): Record<string, U> {
  return Object.fromEntries(Object.entries(values || {}).map(([key, value]) => [key, map(value)]));
}

function toChecks(raw: Record<string, { completed?: boolean }> | null): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const [key, check] of Object.entries(raw || {})) {
    if (check?.completed) out[key] = true;
  }
  return out;
}

/** What `formatError` in `main.go` puts before the message of a save refused because the file changed. */
const CHANGED_PREFIX = '[changed] ';

async function save<T>(result: Promise<T>): Promise<T> {
  try {
    return await result;
  } catch (err: any) {
    const message = String(err?.message ?? err);
    if (!message.startsWith(CHANGED_PREFIX)) throw err;
    throw new ChangedError(message.slice(CHANGED_PREFIX.length));
  }
}

const dictation: DictationClient = {
  getStatus: () => app.GetSTTStatus(),
  start: () => app.StartSTTRecording(),
  stopAndTranscribe: () => app.StopAndTranscribeSTT(),
  cancel: () => app.CancelSTTRecording(),
  onMicLevel: (listener) => onEvent('stt:mic_level', listener)
};

/** Calls the Go methods in `app.go` through the generated bindings. No other file may import `wailsjs/`. */
export class WailsClient implements StudioClient {
  readonly mathliveFontsDir = '/mathlive/fonts';

  getRecentGraphs(): Promise<string[]> {
    return app.GetRecentGraphs();
  }

  selectGraphDirectory(): Promise<string> {
    return app.SelectGraphDirectory();
  }

  selectParentDirectory(): Promise<string> {
    return app.SelectParentDirectory();
  }

  createGraphWorkspace(
    parentDir: string,
    folderName: string,
    input: graph.ManifestInputDTO
  ): Promise<graph.GraphMutationResultDTO> {
    const payload = wails.graph.ManifestInputDTO.createFrom(input);
    return app.CreateGraphWorkspace(parentDir, folderName, payload);
  }

  loadGraph(dir: string): Promise<graph.GraphDTO> {
    return app.LoadGraph(dir);
  }

  updateManifest(
    dir: string,
    input: graph.ManifestInputDTO
  ): Promise<graph.GraphMutationResultDTO> {
    return save(app.UpdateManifest(dir, wails.graph.ManifestInputDTO.createFrom(input)));
  }

  validateGraph(dir: string): Promise<graph.ValidationResultDTO> {
    return app.ValidateGraph(dir);
  }

  getGraphStats(dir: string): Promise<graph.GraphStatsDTO> {
    return app.GetGraphStats(dir);
  }

  onWorkspaceChanged(listener: (changes?: WorkspaceChangeFlags) => void): () => void {
    return onEvent('workspace:changed', listener);
  }

  getGuide(dir: string, guideId: string): Promise<graph.GuideDetailDTO> {
    return app.GetGuide(dir, guideId);
  }

  getLearningPath(dir: string, guideId: string): Promise<string[]> {
    return app.GetLearningPath(dir, guideId);
  }

  listGuideFolders(dir: string): Promise<string[]> {
    return app.ListGuideFolders(dir);
  }

  createGuide(dir: string, req: graph.CreateGuideRequest): Promise<graph.GraphMutationResultDTO> {
    return app.CreateGuide(dir, wails.graph.CreateGuideRequest.createFrom(req));
  }

  saveGuide(dir: string, req: graph.SaveGuideRequest): Promise<graph.GraphMutationResultDTO> {
    return save(app.SaveGuide(dir, wails.graph.SaveGuideRequest.createFrom(req)));
  }

  moveGuide(
    dir: string,
    guideId: string,
    targetFolder: string
  ): Promise<graph.GraphMutationResultDTO> {
    return app.MoveGuide(dir, guideId, targetFolder);
  }

  previewRenameGuide(
    dir: string,
    oldId: string,
    newId: string
  ): Promise<workspace.ImpactPreviewDTO> {
    return app.PreviewRenameGuide(dir, oldId, newId);
  }

  renameGuide(dir: string, oldId: string, newId: string): Promise<graph.GraphMutationResultDTO> {
    return app.RenameGuide(dir, oldId, newId);
  }

  previewDeleteGuide(
    dir: string,
    guideId: string,
    unlinkReferences: boolean
  ): Promise<workspace.ImpactPreviewDTO> {
    return app.PreviewDeleteGuide(dir, guideId, unlinkReferences);
  }

  deleteGuide(
    dir: string,
    guideId: string,
    opts: workspace.DeleteGuideOptions
  ): Promise<graph.GraphMutationResultDTO> {
    return app.DeleteGuide(dir, guideId, wails.workspace.DeleteGuideOptions.createFrom(opts));
  }

  getQuizItems(dir: string, guideId: string): Promise<quiz.EditableItem[]> {
    return app.GetQuizItems(dir, guideId);
  }

  saveQuizItem(dir: string, item: quiz.QuizItemDTO, baseRevision: string): Promise<string> {
    return save(app.SaveQuizItem(dir, item as wails.quiz.QuizItemDTO, baseRevision));
  }

  deleteQuizItem(dir: string, itemId: string, baseRevision: string): Promise<void> {
    return save(app.DeleteQuizItem(dir, itemId, baseRevision));
  }

  listStandaloneQuizzes(dir: string): Promise<quizzes.StandaloneQuizSummaryDTO[]> {
    return app.ListStandaloneQuizzes(dir);
  }

  getStandaloneQuiz(dir: string, quizId: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    return app.GetStandaloneQuiz(dir, quizId);
  }

  listCurriculums(dir: string): Promise<curriculum.CurriculumSummaryDTO[]> {
    return app.ListCurriculums(dir);
  }

  getCurriculum(dir: string, curriculumId: string): Promise<curriculum.CurriculumDetailDTO> {
    return app.GetCurriculum(dir, curriculumId);
  }

  createCurriculum(
    dir: string,
    req: curriculum.CreateCurriculumRequest
  ): Promise<curriculum.CurriculumDetailDTO> {
    return app.CreateCurriculum(dir, wails.curriculum.CreateCurriculumRequest.createFrom(req));
  }

  saveCurriculum(
    dir: string,
    curriculumId: string,
    input: curriculum.CurriculumInputDTO
  ): Promise<curriculum.CurriculumDetailDTO> {
    const payload = wails.curriculum.CurriculumInputDTO.createFrom(input);
    return save(app.SaveCurriculum(dir, curriculumId, payload));
  }

  renameCurriculum(
    dir: string,
    oldId: string,
    newId: string
  ): Promise<curriculum.RenameCurriculumResultDTO> {
    return app.RenameCurriculum(dir, oldId, newId);
  }

  moveCurriculum(
    dir: string,
    curriculumId: string,
    targetFolder: string
  ): Promise<curriculum.CurriculumDetailDTO> {
    return app.MoveCurriculum(dir, curriculumId, targetFolder);
  }

  duplicateCurriculum(
    dir: string,
    sourceId: string,
    newId: string,
    newTitle: string,
    targetFolder: string
  ): Promise<curriculum.CurriculumDetailDTO> {
    return app.DuplicateCurriculum(dir, sourceId, newId, newTitle, targetFolder);
  }

  deleteCurriculum(
    dir: string,
    curriculumId: string
  ): Promise<curriculum.DeleteCurriculumResultDTO> {
    return app.DeleteCurriculum(dir, curriculumId);
  }

  async getPracticeHistory(dir: string): Promise<Record<string, practice.PracticeRecordDTO>> {
    return mapValues(await app.GetPracticeHistory(dir), toRecord);
  }

  recordPracticeAttempt(
    dir: string,
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<void> {
    return app.RecordPracticeAttempt(dir, itemId, guideId, correct);
  }

  async getQuizPracticeHistory(
    dir: string
  ): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    return mapValues(await app.GetQuizPracticeHistory(dir), toRecord);
  }

  recordQuizAttempt(
    dir: string,
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<void> {
    return app.RecordQuizAttempt(dir, quizId, itemId, correct);
  }

  async getCurriculumChecks(dir: string): Promise<Record<string, boolean>> {
    return toChecks(await app.GetCurriculumProgress(dir));
  }

  async setCurriculumCheck(
    dir: string,
    key: string,
    completed: boolean
  ): Promise<Record<string, boolean>> {
    return toChecks(await app.SetCurriculumCheck(dir, key, completed));
  }

  getCurriculumCheckCount(dir: string, curriculumId: string): Promise<number> {
    return app.GetCurriculumCheckCount(dir, curriculumId);
  }

  resetCurriculumProgress(dir: string, curriculumId: string): Promise<number> {
    return app.ResetCurriculumProgress(dir, curriculumId);
  }

  resolveImageUrl(src: string, sourceDir: string, dir: string): string {
    return resolveWorkspaceImageUrl(src, sourceDir, dir);
  }

  openWorkspaceMaterial(dir: string, path: string): Promise<void> {
    return app.OpenWorkspaceMaterial(dir, path);
  }

  async openExternalUrl(url: string): Promise<void> {
    try {
      await app.OpenExternalURL(url);
    } catch {
      BrowserOpenURL(url);
    }
  }

  setNativeTheme(theme: ThemeMode): void {
    try {
      if (theme === 'light') {
        WindowSetLightTheme();
      } else {
        WindowSetDarkTheme();
      }
    } catch {
      // ignore outside Wails runtime
    }
  }

  async setHasUnsavedChanges(dirty: boolean): Promise<void> {
    if (hasMethod('SetHasUnsavedChanges')) await app.SetHasUnsavedChanges(dirty);
  }

  onCloseRequested(listener: () => void): () => void {
    return onEvent('app:close-requested', listener);
  }

  async confirmClose(): Promise<void> {
    if (hasMethod('ConfirmClose')) await app.ConfirmClose();
  }

  get dictation(): DictationClient | null {
    return hasMethod('GetSTTStatus') ? dictation : null;
  }
}
