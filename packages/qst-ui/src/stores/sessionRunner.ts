import { makeAutoObservable, runInAction } from 'mobx';
import type { quiz } from '../models';
import {
  type CardSnapshot,
  type DeckStatusFilter,
  type PracticeResultState,
  type SessionStage,
  shuffleArray
} from './types';
import { gradePracticeAnswer, initPracticeAnswer } from './practiceGrading';

export interface HistoryRecordLike {
  attempts: number;
  last_correct: boolean;
}

export type SubmitOutcome =
  | { kind: 'noop' }
  | { kind: 'invalid'; error: string }
  | { kind: 'revealed_essay' }
  | { kind: 'recorded'; card: quiz.QuizItemDTO; isCorrect: boolean; feedback: string };

/**
 * Reusable MobX reactive session controller shared by Graph Practice and Standalone Quizzes.
 * Manages stage lifecycle (overview -> running -> summary), status filtering, card snapshots,
 * scoring, missed-question tracking, exact-deck restarts, and study keyboard shortcuts.
 */
export class SessionRunner {
  stage: SessionStage = 'overview';
  filter: DeckStatusFilter = 'all';
  shuffled: boolean = false;
  deck: quiz.QuizItemDTO[] = [];
  lastRunItems: quiz.QuizItemDTO[] = [];
  index: number = 0;
  sessionScore: { correct: number; total: number } = { correct: 0, total: 0 };
  missedIds: string[] = [];
  snapshots: Record<number, CardSnapshot> = {};
  answer: Record<string, any> = {};
  checked: boolean = false;
  result: PracticeResultState | null = null;
  private submitting = false;

  constructor() {
    makeAutoObservable<SessionRunner, 'submitting'>(
      this,
      { submitting: false },
      { autoBind: true }
    );
  }

  get currentCard(): quiz.QuizItemDTO | undefined {
    return this.deck[this.index];
  }

  getFilteredItems(
    pool: quiz.QuizItemDTO[],
    getRecord: (item: quiz.QuizItemDTO) => HistoryRecordLike | undefined,
    filter: DeckStatusFilter = this.filter
  ): quiz.QuizItemDTO[] {
    return pool.filter((item) => {
      if (filter === 'all') return true;
      const rec = getRecord(item);
      if (filter === 'unseen') {
        return !rec || rec.attempts === 0;
      }
      return Boolean(rec && rec.attempts > 0 && !rec.last_correct);
    });
  }

  getMasteredCount(
    pool: quiz.QuizItemDTO[],
    getRecord: (item: quiz.QuizItemDTO) => HistoryRecordLike | undefined
  ): number {
    let mastered = 0;
    for (const item of pool) {
      const rec = getRecord(item);
      if (rec && rec.last_correct) mastered++;
    }
    return mastered;
  }

  getMissedItems(fallbackPool: quiz.QuizItemDTO[] = []): quiz.QuizItemDTO[] {
    if (this.missedIds.length === 0) return [];
    const missedSet = new Set(this.missedIds);
    const source =
      this.deck.length > 0
        ? this.deck
        : this.lastRunItems.length > 0
          ? this.lastRunItems
          : fallbackPool;
    return source.filter((it) => missedSet.has(it.id));
  }

  startRun(items: quiz.QuizItemDTO[]): boolean {
    if (items.length === 0) return false;
    this.lastRunItems = [...items];
    this.deck = this.shuffled ? shuffleArray(items) : [...items];
    this.index = 0;
    this.sessionScore = { correct: 0, total: 0 };
    this.missedIds = [];
    this.snapshots = {};
    this.stage = 'running';
    this.loadCardAt(0);
    return true;
  }

  restartRun(): boolean {
    const base = this.lastRunItems.length > 0 ? this.lastRunItems : this.deck;
    return this.startRun(base);
  }

  retryMissed(fallbackPool: quiz.QuizItemDTO[] = []): boolean {
    const missedItems = this.getMissedItems(fallbackPool);
    if (missedItems.length === 0) return false;
    return this.startRun(missedItems);
  }

  exitRun() {
    this.stage = 'overview';
  }

  finishRun() {
    this.saveCurrentSnapshot();
    this.stage = 'summary';
  }

  resetToOverview() {
    this.stage = 'overview';
    this.deck = [];
    this.lastRunItems = [];
    this.index = 0;
    this.sessionScore = { correct: 0, total: 0 };
    this.missedIds = [];
    this.snapshots = {};
    this.answer = {};
    this.checked = false;
    this.result = null;
  }

  /** Updates a renamed guide in the cards of this run, which keep their order and answers. */
  renameGuide(oldId: string, newId: string) {
    const rename = (card: quiz.QuizItemDTO) =>
      card.guide_id === oldId ? { ...card, guide_id: newId } : card;
    this.deck = this.deck.map(rename);
    this.lastRunItems = this.lastRunItems.map(rename);
  }

  saveCurrentSnapshot() {
    if (this.deck.length === 0) return;
    this.snapshots = {
      ...this.snapshots,
      [this.index]: {
        answer: this.answer,
        checked: this.checked,
        result: this.result
      }
    };
  }

  loadCardAt(index: number) {
    const card = this.deck[index];
    const existing = this.snapshots[index];
    if (existing) {
      this.answer = existing.answer;
      this.checked = existing.checked;
      this.result = existing.result;
      return;
    }
    this.checked = false;
    this.result = null;
    this.answer = card ? initPracticeAnswer(card) : {};
  }

  nextCard(): boolean {
    if (this.index < this.deck.length - 1) {
      this.saveCurrentSnapshot();
      this.index++;
      this.loadCardAt(this.index);
      return true;
    }
    return false;
  }

  prevCard(): boolean {
    if (this.index > 0) {
      this.saveCurrentSnapshot();
      this.index--;
      this.loadCardAt(this.index);
      return true;
    }
    return false;
  }

  recordOutcome(card: quiz.QuizItemDTO, result: PracticeResultState) {
    const { isCorrect } = result;
    this.checked = true;
    this.result = result;
    this.sessionScore = {
      correct: this.sessionScore.correct + (isCorrect ? 1 : 0),
      total: this.sessionScore.total + 1
    };
    if (!isCorrect && !this.missedIds.includes(card.id)) {
      this.missedIds = [...this.missedIds, card.id];
    }
    this.saveCurrentSnapshot();
  }

  async submitAnswer(): Promise<SubmitOutcome> {
    const card = this.deck[this.index];
    if (!card || this.checked || this.submitting) return { kind: 'noop' };

    this.submitting = true;
    const cardIndex = this.index;
    const activeAnswer = this.answer;
    try {
      const graded = await gradePracticeAnswer(card, activeAnswer);
      return runInAction((): SubmitOutcome => {
        // Guard against the user navigating away while an async grader ran
        if (this.index !== cardIndex || this.deck[this.index]?.id !== card.id || this.checked) {
          return { kind: 'noop' };
        }

        if (graded.validationError) {
          this.answer.validationError = graded.validationError;
          return { kind: 'invalid', error: graded.validationError };
        }
        if ('validationError' in this.answer) {
          this.answer.validationError = '';
        }
        if (graded.selfGraded) {
          this.answer.revealed = true;
          return { kind: 'revealed_essay' };
        }

        this.recordOutcome(card, {
          isCorrect: graded.isCorrect,
          feedback: graded.feedback,
          blankResults: graded.blankResults
        });
        return {
          kind: 'recorded',
          card,
          isCorrect: graded.isCorrect,
          feedback: graded.feedback
        };
      });
    } finally {
      this.submitting = false;
    }
  }

  selfGradeEssay(understood: boolean): quiz.QuizItemDTO | null {
    const card = this.deck[this.index];
    if (!card || this.checked) return null;
    this.recordOutcome(card, {
      isCorrect: understood,
      feedback: understood ? 'Marked as Understood' : 'Marked for Review'
    });
    return card;
  }

  /** Shows the answer without grading one. It counts as incorrect, so the question comes back for review. */
  giveUp(): quiz.QuizItemDTO | null {
    const card = this.deck[this.index];
    if (!card || this.checked) return null;
    const type = card.type || 'multiple_choice';
    const onlyCorrectChoice =
      type === 'multiple_choice' || type === 'true_false'
        ? card.choices?.find((c) => c.correct)
        : undefined;
    this.recordOutcome(card, {
      isCorrect: false,
      feedback: onlyCorrectChoice?.feedback || card.feedback,
      gaveUp: true
    });
    return card;
  }

  /**
   * Handles keyboard shortcuts while running a session:
   * - 1..9: select/toggle choices on choice cards
   * - Enter: check answer / reveal essay rubric when unchecked, or advance/finish when checked
   * - ArrowLeft / ArrowRight: step backward anytime or forward to already-visited/checked cards
   */
  handleStudyKeydown(
    e: KeyboardEvent,
    callbacks: {
      onSubmit: () => void;
      onAdvance: () => void;
      onPrev: () => void;
    }
  ): boolean {
    if (this.stage !== 'running') return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;

    const card = this.currentCard;
    if (!card) return false;

    const target = e.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'MATH-FIELD' ||
        target.isContentEditable ||
        Boolean(target.closest?.('math-field'))
      ) {
        return false;
      }
    }

    const qType = card.type || 'multiple_choice';

    // Number keys 1-9 select/toggle choices on choice-based cards
    if (/^[1-9]$/.test(e.key) && !this.checked) {
      if (qType === 'multiple_choice' || qType === 'true_false' || qType === 'multiple_answers') {
        const choices = this.answer.choices || card.choices || [];
        const choiceIdx = Number(e.key) - 1;
        if (choiceIdx >= 0 && choiceIdx < choices.length) {
          e.preventDefault();
          const chosen = choices[choiceIdx];
          if (qType === 'multiple_answers') {
            const selectedList: string[] = this.answer.selectedIds || [];
            if (selectedList.includes(chosen.id)) {
              this.answer.selectedIds = selectedList.filter((id) => id !== chosen.id);
            } else {
              this.answer.selectedIds = [...selectedList, chosen.id];
            }
          } else {
            this.answer.choiceId = chosen.id;
          }
          this.answer.validationError = '';
          return true;
        }
      }
    }

    if (e.key === 'ArrowLeft') {
      if (this.index > 0) {
        e.preventDefault();
        callbacks.onPrev();
        return true;
      }
      return false;
    }

    if (e.key === 'ArrowRight') {
      const canGoNext =
        this.index < this.deck.length - 1 &&
        (this.checked || Boolean(this.snapshots[this.index + 1]));
      if (canGoNext) {
        e.preventDefault();
        callbacks.onAdvance();
        return true;
      }
      return false;
    }

    if (e.key === 'Enter') {
      // Allow focused non-choice buttons (e.g., Exit, Prev, Peek Source, Understood) to handle Enter natively
      if (target && (target.tagName === 'BUTTON' || target.tagName === 'A')) {
        if (!target.classList.contains('practice-choice-btn')) {
          return false;
        }
      }

      if (this.checked) {
        e.preventDefault();
        callbacks.onAdvance();
        return true;
      }

      if (qType === 'essay') {
        if (!this.answer.revealed) {
          e.preventDefault();
          this.answer.revealed = true;
          return true;
        }
        return false;
      }

      // Until something is chosen, let Enter press the focused choice
      const hasChoice = Boolean(this.answer.choiceId || this.answer.selectedIds?.length);
      if (!hasChoice && target?.classList.contains('practice-choice-btn')) return false;

      e.preventDefault();
      callbacks.onSubmit();
      return true;
    }

    return false;
  }
}
