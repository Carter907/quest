import type { QstBackend, QstCapabilities } from '@qst/ui/backend';
import { encodePath, resolveImagePath } from '@qst/ui/imagePaths';
import type { GraphOverview, practice, quiz } from '@qst/ui/models';
import type { DataProvider } from '@qst/ui/stores/viewer/dataProvider';
import { GraphApi, type Progress } from './api';

/** Gets a graph from `quest serve` and saves progress there. Nothing is cached, so guides are always up to date. */
export class GraphBackend implements DataProvider, QstBackend {
  readonly capabilities: QstCapabilities = {
    mathliveFontsDir: '/assets/mathlive/fonts'
  };

  private readonly api: GraphApi;
  private readonly onProblem: (message: string) => void;
  private progress: Progress = { practice: {}, quizzes: {}, curriculum_checks: {} };

  constructor(name: string, onProblem: (message: string) => void) {
    this.api = new GraphApi(name);
    this.onProblem = onProblem;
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
    return resolveImagePath(src, sourceDir, (path) => this.api.imageUrl(path));
  }

  // The stores don't handle a failure here, so report it and carry on with the progress already known.

  private async loadProgress(): Promise<Progress> {
    try {
      this.progress = await this.api.progress();
    } catch (err) {
      this.onProblem(`Your saved progress couldn't be loaded: ${(err as Error).message}`);
    }
    return this.progress;
  }

  private async save(
    kind: 'practice' | 'quizzes' | 'curriculums',
    change: object
  ): Promise<Progress> {
    try {
      this.progress = await this.api.saveProgress(kind, change);
    } catch (err) {
      this.onProblem(`This wasn't saved: ${(err as Error).message}`);
    }
    return this.progress;
  }
}
