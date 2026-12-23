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
import type { DataProvider } from '../data/provider';

export class StaticWebBackend implements QstBackend {
  readonly capabilities: QstCapabilities = {
    readOnly: true,
    mathliveFontsDir: '/assets/mathlive/fonts'
  };

  private readonly provider: DataProvider;
  private practiceHistoryCache: Record<string, practice.PracticeRecordDTO> = {};
  private quizHistoryCache: Record<string, practice.QuizPracticeRecordDTO> = {};
  private curriculumChecksCache: Record<string, boolean> = {};

  constructor(provider: DataProvider) {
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
    this.practiceHistoryCache = loadPracticeHistory();
    return this.practiceHistoryCache;
  }

  async recordPracticeAttempt(
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<Record<string, practice.PracticeRecordDTO>> {
    this.practiceHistoryCache = recordPracticeAttemptLocal(
      this.practiceHistoryCache,
      itemId,
      guideId,
      correct
    );
    return this.practiceHistoryCache;
  }

  async loadQuizHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    this.quizHistoryCache = loadQuizHistory();
    return this.quizHistoryCache;
  }

  async recordQuizAttempt(
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    this.quizHistoryCache = recordQuizAttemptLocal(
      this.quizHistoryCache,
      quizId,
      itemId,
      correct
    );
    return this.quizHistoryCache;
  }

  async loadCurriculumChecks(): Promise<Record<string, boolean>> {
    this.curriculumChecksCache = loadCurriculumChecks();
    return this.curriculumChecksCache;
  }

  async setCurriculumCheck(
    checkKey: string,
    completed: boolean
  ): Promise<Record<string, boolean>> {
    this.curriculumChecksCache = setCurriculumCheckLocal(
      this.curriculumChecksCache,
      checkKey,
      completed
    );
    return this.curriculumChecksCache;
  }

  resolveMaterialUrl(dataPath?: string): string {
    if (!dataPath) return '';
    return this.provider.resolveDataUrl(dataPath);
  }
}
