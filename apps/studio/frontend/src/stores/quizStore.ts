import { makeAutoObservable } from 'mobx';
import {
  GetQuizPracticeHistory,
  GetStandaloneQuiz,
  ListStandaloneQuizzes,
  RecordQuizAttempt
} from '../../wailsjs/go/main/App.js';
import type { practice, quiz, quizzes } from '../../wailsjs/go/models';
import { SessionRunner } from './sessionRunner';
import { PREF_KEYS, parseDeckFilter, readStorage, writeStorage } from './storage';
import {
  type PracticeResultState,
  type QuizDeckFilter,
  type QuizStage,
  type WorkspaceMode,
  getQuizRecordKey
} from './types';

export interface QuizStoreHost {
  readonly graphDir: string;
  readonly isCompactViewport: boolean;
  readonly workspaceMode: WorkspaceMode;
  quizSidebarOpen: boolean;
  setWorkspaceMode(mode: WorkspaceMode): void;
  setStatusMessage(msg: string): void;
  selectGuide(id: string): Promise<void>;
  onQuizAttemptRecorded(): void;
}

export class QuizStore {
  private readonly host: QuizStoreHost;

  standaloneQuizzes: quizzes.StandaloneQuizSummaryDTO[] = [];
  standaloneQuizzesError: string = '';
  selectedQuizId: string = '';
  selectedQuiz: quizzes.StandaloneQuizDetailDTO | null = null;
  quizHistory: Record<string, practice.QuizPracticeRecordDTO> = {};
  quizSession = new SessionRunner();

  constructor(host: QuizStoreHost) {
    this.host = host;
    makeAutoObservable<QuizStore, 'host'>(this, { host: false }, { autoBind: true });
  }

  loadPrefs() {
    this.quizSession.filter = parseDeckFilter(readStorage(PREF_KEYS.quizFilter));
    this.quizSession.shuffled = readStorage(PREF_KEYS.quizShuffled) === 'true';
  }

  get quizStage(): QuizStage {
    return this.quizSession.stage;
  }
  get quizDeck(): quiz.QuizItemDTO[] {
    return this.quizSession.deck;
  }
  get quizIndex(): number {
    return this.quizSession.index;
  }
  get quizFilter(): QuizDeckFilter {
    return this.quizSession.filter;
  }
  set quizFilter(val: QuizDeckFilter) {
    this.quizSession.filter = val;
    writeStorage(PREF_KEYS.quizFilter, val);
  }
  get quizShuffled(): boolean {
    return this.quizSession.shuffled;
  }
  set quizShuffled(val: boolean) {
    this.quizSession.shuffled = val;
    writeStorage(PREF_KEYS.quizShuffled, String(val));
  }
  get quizSessionScore() {
    return this.quizSession.sessionScore;
  }
  get quizMissedIds(): string[] {
    return this.quizSession.missedIds;
  }
  get quizAnswer() {
    return this.quizSession.answer;
  }
  get quizChecked(): boolean {
    return this.quizSession.checked;
  }
  get quizResult(): PracticeResultState | null {
    return this.quizSession.result;
  }

  async loadQuizHistory() {
    try {
      this.quizHistory = await GetQuizPracticeHistory(this.host.graphDir);
    } catch {
      this.quizHistory = {};
    }
  }

  async refreshInPlace() {
    if (!this.host.graphDir) return;
    try {
      this.standaloneQuizzesError = '';
      this.standaloneQuizzes = await ListStandaloneQuizzes(this.host.graphDir);

      // Do not disturb an active running quiz session; sidebar list & TopBar count still update
      if (this.quizSession.stage === 'running') {
        return;
      }

      if (this.standaloneQuizzes.length === 0) {
        this.selectedQuizId = '';
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
        return;
      }

      const stillExists = this.standaloneQuizzes.some((q) => q.id === this.selectedQuizId);
      if (stillExists) {
        this.selectedQuiz = await GetStandaloneQuiz(this.host.graphDir, this.selectedQuizId);
      } else {
        await this.selectStandaloneQuiz(this.standaloneQuizzes[0].id);
      }
    } catch (err: any) {
      this.standaloneQuizzesError = `${err}`;
      if (this.quizSession.stage !== 'running') {
        this.standaloneQuizzes = [];
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
      }
    }
  }

  async loadStandaloneQuizzes(autoSelectFirst = false) {
    if (!this.host.graphDir) {
      this.standaloneQuizzes = [];
      this.standaloneQuizzesError = '';
      return;
    }
    try {
      this.standaloneQuizzesError = '';
      this.standaloneQuizzes = await ListStandaloneQuizzes(this.host.graphDir);
      if (this.standaloneQuizzes.length === 0) {
        this.selectedQuizId = '';
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
        return;
      }
      const stillExists = this.standaloneQuizzes.some((q) => q.id === this.selectedQuizId);
      if (stillExists) {
        await this.selectStandaloneQuiz(this.selectedQuizId);
      } else if (autoSelectFirst || this.host.workspaceMode === 'quizzes') {
        await this.selectStandaloneQuiz(this.standaloneQuizzes[0].id);
      } else {
        this.selectedQuizId = '';
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
      }
    } catch (err: any) {
      this.standaloneQuizzes = [];
      this.standaloneQuizzesError = `${err}`;
      this.selectedQuiz = null;
      this.quizSession.resetToOverview();
    }
  }

  async reloadStandaloneQuizzes() {
    await this.loadQuizHistory();
    await this.loadStandaloneQuizzes(true);
    if (!this.standaloneQuizzesError) {
      this.host.setStatusMessage(
        `Loaded ${this.standaloneQuizzes.length} standalone quiz${this.standaloneQuizzes.length === 1 ? '' : 'zes'}`
      );
    } else {
      this.host.setStatusMessage(`Quiz load error: ${this.standaloneQuizzesError}`);
    }
  }

  async selectStandaloneQuiz(quizID: string) {
    if (!this.host.graphDir || !quizID) return;
    try {
      this.standaloneQuizzesError = '';
      this.selectedQuizId = quizID;
      this.selectedQuiz = await GetStandaloneQuiz(this.host.graphDir, quizID);
      this.host.quizSidebarOpen = !this.host.isCompactViewport;
      this.quizSession.resetToOverview();
    } catch (err: any) {
      this.selectedQuiz = null;
      this.quizSession.resetToOverview();
      this.standaloneQuizzesError = `${err}`;
      this.host.setStatusMessage(`Failed to load quiz: ${err}`);
    }
  }

  private getQuizHistoryRecord = (item: quiz.QuizItemDTO) => {
    return this.quizHistory[getQuizRecordKey(this.selectedQuizId, item.id)];
  };

  getFilteredQuizItems(filter: QuizDeckFilter = this.quizFilter): quiz.QuizItemDTO[] {
    return this.quizSession.getFilteredItems(
      this.selectedQuiz?.items || [],
      this.getQuizHistoryRecord,
      filter
    );
  }

  getQuizMasteredCount(): number {
    return this.quizSession.getMasteredCount(
      this.selectedQuiz?.items || [],
      this.getQuizHistoryRecord
    );
  }

  startQuizRun(itemsOverride?: quiz.QuizItemDTO[]) {
    const baseItems = itemsOverride ?? this.getFilteredQuizItems(this.quizFilter);
    if (!this.quizSession.startRun(baseItems)) return;
    this.host.quizSidebarOpen = false;
  }

  restartQuizRun() {
    if (!this.quizSession.restartRun()) return;
    this.host.quizSidebarOpen = false;
  }

  retryMissedQuestions() {
    if (!this.selectedQuiz) return;
    if (!this.quizSession.retryMissed(this.selectedQuiz.items)) return;
    this.host.quizSidebarOpen = false;
  }

  exitQuizRun() {
    this.quizSession.exitRun();
    this.host.quizSidebarOpen = !this.host.isCompactViewport;
  }

  finishQuizRun() {
    this.quizSession.finishRun();
    this.host.quizSidebarOpen = !this.host.isCompactViewport;
  }

  nextQuizCard() {
    this.quizSession.nextCard();
  }

  prevQuizCard() {
    this.quizSession.prevCard();
  }

  private async persistQuizAttempt(itemID: string, isCorrect: boolean) {
    try {
      await RecordQuizAttempt(this.host.graphDir, this.selectedQuizId, itemID, isCorrect);
      await this.loadQuizHistory();
      this.host.onQuizAttemptRecorded();
    } catch (err: any) {
      this.host.setStatusMessage(`Quiz record error: ${err}`);
    }
  }

  async submitQuizAnswer() {
    const outcome = await this.quizSession.submitAnswer();
    if (outcome.kind === 'recorded') {
      await this.persistQuizAttempt(outcome.card.id, outcome.isCorrect);
    }
  }

  async selfGradeQuizEssay(understood: boolean) {
    const card = this.quizSession.selfGradeEssay(understood);
    if (card) {
      await this.persistQuizAttempt(card.id, understood);
    }
  }

  async jumpToRelatedGuide(guideID: string) {
    if (!guideID) return;
    this.host.setWorkspaceMode('graph');
    await this.host.selectGuide(guideID);
  }

  handleStudyKeydown(e: KeyboardEvent): boolean {
    if (this.quizSession.stage !== 'running') return false;
    return this.quizSession.handleStudyKeydown(e, {
      onSubmit: () => {
        void this.submitQuizAnswer();
      },
      onAdvance: () => {
        if (this.quizIndex < this.quizDeck.length - 1) {
          this.nextQuizCard();
        } else {
          this.finishQuizRun();
        }
      },
      onPrev: () => {
        this.prevQuizCard();
      }
    });
  }
}
