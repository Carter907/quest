import { makeObservable, observable } from 'mobx';
import type { QstBackend, QstCapabilities } from '@qst/ui/backend';
import { encodePath, resolveImagePath } from '@qst/ui/imagePaths';
import type { GraphOverview, practice, quiz } from '@qst/ui/models';
import type { DataProvider } from '@qst/ui/stores/viewer/dataProvider';
import {
  NoteOutdatedError,
  type NoteInput,
  type NotesBackend
} from '@qst/ui/stores/viewer/notesBackend';
import { ApiError, GraphApi, type Progress } from './api';

/** Picks out the failures that mean a note was changed (409) or deleted (404) since the page read it. */
function explainOutdated(err: unknown): never {
  if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
    throw new NoteOutdatedError();
  }
  throw err;
}

/** Gets a graph from `quest serve` and saves progress there. Nothing is cached, so guides are always up to date. */
export class GraphBackend implements DataProvider, QstBackend {
  readonly capabilities: QstCapabilities = {
    mathliveFontsDir: '/assets/mathlive/fonts'
  };

  readonly notes: NotesBackend = {
    loadNotes: () => this.api.notes(),
    saveNote: (note: NoteInput) => this.api.saveNote(note).catch(explainOutdated),
    deleteNote: async (id, updatedAt) => {
      await this.api.deleteNote(id, updatedAt).catch(explainOutdated);
    }
  };

  /** Set to a new value when an image changes, or the browser would keep showing the one it has. */
  imageVersion = '';

  private readonly api: GraphApi;
  private readonly onProblem: (message: string) => void;
  private progress: Progress = { practice: {}, quizzes: {}, curriculum_checks: {} };
  /** Counts saves as they start and finish. */
  private saves = 0;
  private loadingProgress: Promise<Progress> | null = null;

  constructor(library: string, name: string, onProblem: (message: string) => void) {
    this.api = new GraphApi(library, name);
    this.onProblem = onProblem;
    makeObservable(this, { imageVersion: observable });
  }

  get changesUrl(): string {
    return this.api.changesUrl();
  }

  loadManifest(): Promise<GraphOverview> {
    return this.api.overview();
  }

  loadGuide(guideId: string) {
    return this.api.guide(guideId);
  }

  loadAllItems(): Promise<quiz.QuizItemDTO[]> {
    return this.api.questions();
  }

  loadStandaloneQuiz(quizId: string) {
    return this.api.quiz(quizId);
  }

  loadCurriculum(curriculumId: string) {
    return this.api.curriculum(curriculumId);
  }

  clearCache() {}

  async loadPracticeHistory(): Promise<Record<string, practice.PracticeRecordDTO>> {
    return (await this.loadProgress()).practice;
  }

  async loadQuizHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    return (await this.loadProgress()).quizzes;
  }

  async loadCurriculumChecks(): Promise<Record<string, boolean>> {
    return (await this.loadProgress()).curriculum_checks;
  }

  async recordPracticeAttempt(itemId: string, guideId: string, correct: boolean) {
    const change = { item_id: itemId, guide_id: guideId, correct };
    return (await this.save('practice', change)).practice;
  }

  async recordQuizAttempt(quizId: string, itemId: string, correct: boolean) {
    const change = { quiz_id: quizId, item_id: itemId, correct };
    return (await this.save('quizzes', change)).quizzes;
  }

  async setCurriculumCheck(checkKey: string, completed: boolean) {
    const change = { check_key: checkKey, completed };
    return (await this.save('curriculums', change)).curriculum_checks;
  }

  resolveMaterialUrl(dataPath?: string): string {
    return dataPath ? this.api.materialUrl(encodePath(dataPath)) : '';
  }

  resolveImageUrl(src: string, sourceDir: string): string {
    const query = this.imageVersion && `?v=${encodeURIComponent(this.imageVersion)}`;
    return resolveImagePath(src, sourceDir, (path) => this.api.imageUrl(path) + query);
  }

  // The stores don't handle a failure here, so report it and carry on with the progress already known.

  /** Shares one request, because the stores ask for each part of the progress at the same time. */
  private loadProgress(): Promise<Progress> {
    this.loadingProgress ??= this.fetchProgress().finally(() => {
      this.loadingProgress = null;
    });
    return this.loadingProgress;
  }

  private async fetchProgress(): Promise<Progress> {
    const { saves } = this;
    try {
      const progress = await this.api.progress();
      // An answer saved in the meantime may be missing from this, and saving it returned everything.
      if (saves === this.saves) this.progress = progress;
    } catch (err) {
      this.onProblem(`Your saved progress couldn't be loaded: ${(err as Error).message}`);
    }
    return this.progress;
  }

  private async save(
    kind: 'practice' | 'quizzes' | 'curriculums',
    change: object
  ): Promise<Progress> {
    this.saves++;
    try {
      this.progress = await this.api.saveProgress(kind, change);
      this.saves++;
    } catch (err) {
      this.onProblem(`This wasn't saved: ${(err as Error).message}`);
    }
    return this.progress;
  }
}
