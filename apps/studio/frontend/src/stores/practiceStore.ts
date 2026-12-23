import { makeAutoObservable } from 'mobx';
import {
  GetPracticeDeck,
  GetPracticeHistory,
  RecordPracticeAttempt
} from '../../wailsjs/go/main/App.js';
import { quiz, type graph, type practice } from '../../wailsjs/go/models';
import { SessionRunner } from './sessionRunner';
import {
  PREF_KEYS,
  parseAnchorTiming,
  parseDeckFilter,
  readStorage,
  writeStorage
} from './storage';
import type {
  AnchorTiming,
  DeckStatusFilter,
  PracticeResultState,
  PracticeScope,
  RightTab,
  SessionStage,
  WorkspaceMode
} from './types';

export interface PracticeStoreHost {
  readonly graphDir: string;
  readonly graph: graph.GraphDTO | null;
  readonly selectedGuideId: string;
  readonly quizItems: quiz.QuizItemDTO[];
  readonly isCompactViewport: boolean;
  workspaceMode: WorkspaceMode;
  activeRightTab: RightTab;
  rightPaneOpen: boolean;
  leftPaneOpen: boolean;
  startLine: number | null;
  endLine: number | null;
  setStatusMessage(msg: string): void;
  applySegmentRange(segmentStr: string): void;
  selectGuide(
    id: string,
    options?: { preservePractice?: boolean; preserveAnchor?: boolean; force?: boolean }
  ): Promise<void>;
}

export class PracticeStore {
  private readonly host: PracticeStoreHost;

  practiceHistory: Record<string, practice.PracticeRecordDTO> = {};
  practiceScope: PracticeScope = 'guide';
  practiceAnchorGuideId: string = '';
  practiceTourName: string = '';
  practiceFilterScopes: string[] = [];
  practicePool: quiz.QuizItemDTO[] = [];
  practiceAnchorTiming: AnchorTiming = 'after_check';
  practiceSourcePeeked: boolean = false;
  practiceSession = new SessionRunner();

  constructor(host: PracticeStoreHost) {
    this.host = host;
    makeAutoObservable<PracticeStore, 'host'>(this, { host: false }, { autoBind: true });
  }

  loadPrefs() {
    this.practiceSession.filter = parseDeckFilter(readStorage(PREF_KEYS.practiceFilter));
    this.practiceSession.shuffled = readStorage(PREF_KEYS.practiceShuffled) === 'true';
    this.practiceAnchorTiming = parseAnchorTiming(readStorage(PREF_KEYS.practiceAnchorTiming));
  }

  get practiceStage(): SessionStage {
    return this.practiceSession.stage;
  }
  get practiceDeck(): quiz.QuizItemDTO[] {
    return this.practiceSession.deck;
  }
  get practiceIndex(): number {
    return this.practiceSession.index;
  }
  get practiceFilter(): DeckStatusFilter {
    return this.practiceSession.filter;
  }
  set practiceFilter(val: DeckStatusFilter) {
    this.practiceSession.filter = val;
    writeStorage(PREF_KEYS.practiceFilter, val);
  }
  get practiceShuffled(): boolean {
    return this.practiceSession.shuffled;
  }
  set practiceShuffled(val: boolean) {
    this.practiceSession.shuffled = val;
    writeStorage(PREF_KEYS.practiceShuffled, String(val));
  }
  get practiceSessionScore() {
    return this.practiceSession.sessionScore;
  }
  get practiceMissedIds(): string[] {
    return this.practiceSession.missedIds;
  }
  get practiceAnswer() {
    return this.practiceSession.answer;
  }
  get practiceChecked(): boolean {
    return this.practiceSession.checked;
  }
  get practiceResult(): PracticeResultState | null {
    return this.practiceSession.result;
  }

  setPracticeAnchorTiming(val: AnchorTiming) {
    this.practiceAnchorTiming = val;
    writeStorage(PREF_KEYS.practiceAnchorTiming, val);
  }

  async loadPracticeHistory() {
    try {
      this.practiceHistory = await GetPracticeHistory(this.host.graphDir);
    } catch {
      this.practiceHistory = {};
    }
  }

  pruneFilterScopes(validScopes: Set<string>) {
    if (this.practiceFilterScopes.length > 0) {
      this.practiceFilterScopes = this.practiceFilterScopes.filter((s) => validScopes.has(s));
    }
  }

  resetForWorkspace() {
    this.practiceFilterScopes = [];
    this.practiceSession.resetToOverview();
    this.practicePool = [];
    this.practiceAnchorGuideId = '';
    this.practiceTourName = '';
    this.practiceSourcePeeked = false;
  }

  private getPracticeHistoryRecord = (item: quiz.QuizItemDTO) => {
    return this.practiceHistory[item.id];
  };

  getFilteredPracticeItems(filter: DeckStatusFilter = this.practiceFilter): quiz.QuizItemDTO[] {
    return this.practiceSession.getFilteredItems(
      this.practicePool,
      this.getPracticeHistoryRecord,
      filter
    );
  }

  getPracticeMasteredCount(): number {
    return this.practiceSession.getMasteredCount(
      this.practicePool,
      this.getPracticeHistoryRecord
    );
  }

  getPracticeMissedItems(): quiz.QuizItemDTO[] {
    return this.practiceSession.getMissedItems(this.practicePool);
  }

  async openPracticeTab(
    scope?: PracticeScope,
    anchorGuideId?: string,
    options?: { forceOverview?: boolean }
  ) {
    const forceOverview = options?.forceOverview ?? false;
    this.host.activeRightTab = 'practice';
    this.host.rightPaneOpen = true;
    if (this.host.isCompactViewport) {
      this.host.leftPaneOpen = false;
    }

    // Resume an active running session when switching back via the Practice tab
    if (!forceOverview && this.practiceSession.stage === 'running') {
      return;
    }

    if (forceOverview) {
      this.practiceSession.exitRun();
    }
    if (scope) {
      this.practiceScope = scope;
    }
    if (anchorGuideId) {
      this.practiceAnchorGuideId = anchorGuideId;
    } else if (!this.practiceAnchorGuideId && this.host.selectedGuideId) {
      this.practiceAnchorGuideId = this.host.selectedGuideId;
    }

    await this.refreshPracticePool();
  }

  async setPracticeScope(scope: PracticeScope, anchorGuideId?: string) {
    this.practiceScope = scope;
    if (anchorGuideId) {
      this.practiceAnchorGuideId = anchorGuideId;
    } else if (scope !== 'graph' && scope !== 'tour' && this.host.selectedGuideId) {
      this.practiceAnchorGuideId = this.host.selectedGuideId;
    }
    if (this.practiceSession.stage !== 'overview') {
      this.practiceSession.exitRun();
    }
    await this.refreshPracticePool();
  }

  async refreshPracticePool() {
    const scope = this.practiceScope;
    if (scope === 'tour') {
      const tours = this.host.graph?.tours || [];
      if (!tours.some((t) => t.name === this.practiceTourName)) {
        this.practiceTourName = tours[0]?.name || '';
      }
    }

    const anchor = this.practiceAnchorGuideId || this.host.selectedGuideId;
    if (scope !== 'graph' && scope !== 'tour' && anchor) {
      this.practiceAnchorGuideId = anchor;
    }

    if (
      scope === 'guide' &&
      anchor === this.host.selectedGuideId &&
      this.practiceFilterScopes.length === 0
    ) {
      this.practicePool = [...this.host.quizItems];
    } else if (
      this.host.graphDir &&
      (scope === 'graph' || (scope === 'tour' && !!this.practiceTourName) || !!anchor)
    ) {
      try {
        this.practicePool = await GetPracticeDeck(
          this.host.graphDir,
          quiz.PracticeDeckOptions.createFrom({
            scope,
            anchor_guide_id: anchor || '',
            tour_name: this.practiceTourName || '',
            filter_scopes: [...this.practiceFilterScopes]
          })
        );
      } catch (err: any) {
        this.host.setStatusMessage(`Practice deck error: ${err}`);
        this.practicePool =
          scope === 'guide' && this.practiceFilterScopes.length === 0
            ? [...this.host.quizItems]
            : [];
      }
    } else {
      this.practicePool = [];
    }
  }

  async selectPracticeTour(tourName: string) {
    this.practiceTourName = tourName;
    await this.setPracticeScope('tour');
  }

  async togglePracticeScopeFilter(scopeName: string) {
    if (this.practiceFilterScopes.includes(scopeName)) {
      this.practiceFilterScopes = this.practiceFilterScopes.filter((s) => s !== scopeName);
    } else {
      this.practiceFilterScopes = [...this.practiceFilterScopes, scopeName];
    }
    await this.refreshPracticePool();
  }

  async clearPracticeScopeFilters() {
    if (this.practiceFilterScopes.length === 0) return;
    this.practiceFilterScopes = [];
    await this.refreshPracticePool();
  }

  async startPracticeRun(itemsOverride?: quiz.QuizItemDTO[]) {
    const baseItems = itemsOverride ?? this.getFilteredPracticeItems(this.practiceFilter);
    if (!this.practiceSession.startRun(baseItems)) return;
    this.practiceSourcePeeked = false;
    await this.syncPracticeCardAnchor();
  }

  async restartPracticeRun() {
    if (!this.practiceSession.restartRun()) return;
    this.practiceSourcePeeked = false;
    await this.syncPracticeCardAnchor();
  }

  async retryMissedPracticeQuestions() {
    if (!this.practiceSession.retryMissed(this.practicePool)) return;
    this.practiceSourcePeeked = false;
    await this.syncPracticeCardAnchor();
  }

  async exitPracticeRun() {
    this.practiceSession.exitRun();
    this.practiceSourcePeeked = false;
    if (
      this.practiceScope !== 'graph' &&
      this.practiceScope !== 'tour' &&
      !this.practiceAnchorGuideId &&
      this.host.selectedGuideId
    ) {
      this.practiceAnchorGuideId = this.host.selectedGuideId;
    }
    await this.refreshPracticePool();
  }

  finishPracticeRun() {
    this.practiceSession.finishRun();
    this.practiceSourcePeeked = false;
  }

  async syncPracticeCardAnchor(force = false) {
    const current = this.practiceSession.currentCard;
    if (!current) {
      this.host.startLine = null;
      this.host.endLine = null;
      return;
    }

    const shouldReveal =
      force ||
      this.practiceAnchorTiming === 'always' ||
      this.practiceSession.checked ||
      this.practiceSourcePeeked;

    if (!shouldReveal) {
      this.host.startLine = null;
      this.host.endLine = null;
      return;
    }

    if (current.guide_id && current.guide_id !== this.host.selectedGuideId) {
      await this.host.selectGuide(current.guide_id, {
        preservePractice: true,
        preserveAnchor: true
      });
    }

    if (current.segment) {
      this.host.applySegmentRange(current.segment);
    } else {
      this.host.startLine = null;
      this.host.endLine = null;
    }
  }

  async peekPracticeSource() {
    this.practiceSourcePeeked = true;
    await this.syncPracticeCardAnchor(true);
  }

  async jumpToPracticeCardSource(item: quiz.QuizItemDTO) {
    if (!item) return;
    this.host.workspaceMode = 'graph';
    if (item.guide_id && item.guide_id !== this.host.selectedGuideId) {
      await this.host.selectGuide(item.guide_id, {
        preservePractice: true,
        preserveAnchor: true
      });
    }
    if (item.segment) {
      this.host.applySegmentRange(item.segment);
    } else {
      this.host.startLine = null;
      this.host.endLine = null;
    }
    if (this.host.isCompactViewport) {
      this.host.rightPaneOpen = false;
    }
  }

  async nextPracticeCard() {
    if (this.practiceSession.nextCard()) {
      this.practiceSourcePeeked = false;
      await this.syncPracticeCardAnchor();
    }
  }

  async prevPracticeCard() {
    if (this.practiceSession.prevCard()) {
      this.practiceSourcePeeked = false;
      await this.syncPracticeCardAnchor();
    }
  }

  private async persistPracticeAttempt(itemID: string, guideID: string, isCorrect: boolean) {
    try {
      await RecordPracticeAttempt(this.host.graphDir, itemID, guideID, isCorrect);
      await this.loadPracticeHistory();
    } catch (err: any) {
      this.host.setStatusMessage(`Practice record error: ${err}`);
    }
  }

  async submitPracticeAnswer() {
    const outcome = await this.practiceSession.submitAnswer();
    if (outcome.kind === 'recorded') {
      await this.syncPracticeCardAnchor(true);
      await this.persistPracticeAttempt(outcome.card.id, outcome.card.guide_id, outcome.isCorrect);
    }
  }

  async selfGradeEssay(understood: boolean) {
    const card = this.practiceSession.selfGradeEssay(understood);
    if (card) {
      await this.syncPracticeCardAnchor(true);
      await this.persistPracticeAttempt(card.id, card.guide_id, understood);
    }
  }

  handleStudyKeydown(e: KeyboardEvent): boolean {
    if (this.practiceSession.stage !== 'running') return false;
    return this.practiceSession.handleStudyKeydown(e, {
      onSubmit: () => {
        void this.submitPracticeAnswer();
      },
      onAdvance: () => {
        if (this.practiceIndex < this.practiceDeck.length - 1) {
          void this.nextPracticeCard();
        } else {
          this.finishPracticeRun();
        }
      },
      onPrev: () => {
        void this.prevPracticeCard();
      }
    });
  }
}
