import { makeAutoObservable, runInAction } from 'mobx';
import type { QstBackend } from '../backend';
import type { practice, quiz, quizzes } from '../models';
import { SessionRunner } from './sessionRunner';
import {
  PREF_KEYS,
  parseDeckFilter,
  readStorage,
  saveQuizHistory,
  writeStorage
} from '../storage';
import {
  getQuizRecordKey,
  type PracticeResultState,
  type QuizDeckFilter,
  type QuizStage,
  type WorkspaceMode
} from './types';

export interface QuizStoreHost {
  readonly backend: QstBackend;
  readonly isCompactViewport: boolean;
  workspaceMode: WorkspaceMode;
  quizSidebarOpen: boolean;
  setStatusMessage(msg: string): void;
  syncUrl(replace?: boolean): void;
  reloadBundle?(): Promise<void>;
  selectGuide(id: string): Promise<void>;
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
    makeAutoObservable<QuizStore, 'host' | 'quizSession' | 'getQuizHistoryRecord'>(
      this,
      {
        host: false,
        quizSession: false,
        getQuizHistoryRecord: false
      },
      { autoBind: true }
    );
  }

  loadPrefs() {
    this.quizSession.filter = parseDeckFilter(readStorage(PREF_KEYS.quizFilter));
    this.quizSession.shuffled = readStorage(PREF_KEYS.quizShuffled) === 'true';
  }

  async loadHistory() {
    const history = await this.host.backend.loadQuizHistory();
    runInAction(() => {
      this.quizHistory = history;
    });
  }

  replaceHistory(next: Record<string, practice.QuizPracticeRecordDTO>) {
    this.quizHistory = next;
    saveQuizHistory(next);
  }

  resetHistory() {
    this.quizHistory = {};
  }

  setStandaloneQuizzes(list: quizzes.StandaloneQuizSummaryDTO[]) {
    this.standaloneQuizzes = list;
    this.standaloneQuizzesError = '';
  }

  /** Shows new versions of the quizzes. A run in progress keeps the questions it started with. */
  onQuizzesRefreshed(
    list: quizzes.StandaloneQuizSummaryDTO[],
    selected: quizzes.StandaloneQuizDetailDTO | null
  ) {
    this.setStandaloneQuizzes(list);
    if (selected && selected.id === this.selectedQuizId) {
      this.selectedQuiz = selected;
    } else if (this.quizStage !== 'running' && !list.some((q) => q.id === this.selectedQuizId)) {
      this.selectedQuizId = '';
      this.selectedQuiz = null;
      this.quizSession.resetToOverview();
    }
  }

  // --- Session Getters / Setters ---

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

  // --- Actions ---

  async reloadStandaloneQuizzes() {
    await this.host.reloadBundle?.();
  }

  async selectStandaloneQuiz(quizID: string, options?: { skipUrlSync?: boolean }) {
    if (!quizID) return;
    try {
      runInAction(() => {
        this.standaloneQuizzesError = '';
        this.selectedQuizId = quizID;
      });
      const detail = await this.host.backend.loadStandaloneQuiz(quizID);
      runInAction(() => {
        this.selectedQuiz = detail;
        this.host.quizSidebarOpen = !this.host.isCompactViewport;
        this.quizSession.resetToOverview();
      });
      if (!options?.skipUrlSync) {
        this.host.syncUrl(false);
      }
    } catch (err: any) {
      runInAction(() => {
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
        this.standaloneQuizzesError = err?.message || String(err);
        this.host.setStatusMessage(`Failed to load quiz: ${this.standaloneQuizzesError}`);
      });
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
    if (!this.host.isCompactViewport) {
      this.host.quizSidebarOpen = true;
    }
  }

  finishQuizRun() {
    this.quizSession.finishRun();
    if (!this.host.isCompactViewport) {
      this.host.quizSidebarOpen = true;
    }
  }

  nextQuizCard() {
    this.quizSession.nextCard();
  }

  prevQuizCard() {
    this.quizSession.prevCard();
  }

  private async persistQuizAttempt(itemID: string, isCorrect: boolean) {
    const next = await this.host.backend.recordQuizAttempt(
      this.selectedQuizId,
      itemID,
      isCorrect
    );
    runInAction(() => {
      this.quizHistory = next;
    });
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

  async giveUpQuizCard() {
    const card = this.quizSession.giveUp();
    if (card) {
      await this.persistQuizAttempt(card.id, false);
    }
  }

  async jumpToRelatedGuide(guideID: string) {
    if (!guideID) return;
    this.host.workspaceMode = 'graph';
    await this.host.selectGuide(guideID);
  }
}
