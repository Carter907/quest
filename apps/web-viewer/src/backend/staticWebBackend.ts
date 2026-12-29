import type { QstBackend, QstCapabilities } from '@qst/ui/backend';
import type { curriculum, graph, practice, quiz, quizzes } from '@qst/ui/models';
import {
  loadCurriculumChecks,
  loadPracticeHistory,
  loadQuizHistory,
  recordPracticeAttemptLocal,
  recordQuizAttemptLocal,
  setCurriculumCheckLocal
} from '@qst/ui/storage';
import { BrowserNotes } from '@qst/ui/stores/viewer/browserNotes';
import type { FetchDataProvider } from '../data/provider';

export class StaticWebBackend implements QstBackend {
  readonly capabilities: QstCapabilities = {
    mathliveFontsDir: '/assets/mathlive/fonts'
  };

  readonly notes = new BrowserNotes();

  private readonly provider: FetchDataProvider;

  constructor(provider: FetchDataProvider) {
    this.provider = provider;
  }

  loadGuide(guideId: string): Promise<graph.GuideDetailDTO> {
    return this.provider.loadGuide(guideId);
  }

  loadAllItems(): Promise<quiz.QuizItemDTO[]> {
    return this.provider.loadAllItems();
  }

  loadStandaloneQuiz(quizId: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    return this.provider.loadStandaloneQuiz(quizId);
  }

  loadCurriculum(curriculumId: string): Promise<curriculum.CurriculumDetailDTO> {
    return this.provider.loadCurriculum(curriculumId);
  }

  async loadPracticeHistory(): Promise<Record<string, practice.PracticeRecordDTO>> {
    return loadPracticeHistory();
  }

  async recordPracticeAttempt(
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<Record<string, practice.PracticeRecordDTO>> {
    return recordPracticeAttemptLocal(loadPracticeHistory(), itemId, guideId, correct);
  }

  async loadQuizHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    return loadQuizHistory();
  }

  async recordQuizAttempt(
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    return recordQuizAttemptLocal(loadQuizHistory(), quizId, itemId, correct);
  }

  async loadCurriculumChecks(): Promise<Record<string, boolean>> {
    return loadCurriculumChecks();
  }

  async setCurriculumCheck(
    checkKey: string,
    completed: boolean
  ): Promise<Record<string, boolean>> {
    return setCurriculumCheckLocal(loadCurriculumChecks(), checkKey, completed);
  }

  resolveMaterialUrl(dataPath?: string): string {
    if (!dataPath) return '';
    return this.provider.resolveDataUrl(dataPath);
  }
}
