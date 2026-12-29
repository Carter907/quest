import { makeAutoObservable, runInAction } from 'mobx';
import type { QstBackend } from '../backend';
import type { graph, practice, quiz } from '../models';
import { buildPracticeDeck } from './graphAlgo';
import {
  PREF_KEYS,
  parseAnchorTiming,
  parseDeckFilter,
  readStorage,
  savePracticeHistory,
  writeStorage
} from '../storage';
import { SessionRunner } from './sessionRunner';
import type {
  AnchorTiming,
  DeckStatusFilter,
  PracticeResultState,
  PracticeScope,
  SessionStage,
  WorkspaceMode
} from './types';

export interface PracticeStoreHost {
  readonly backend: QstBackend;
  readonly graph: graph.GraphDTO | null;
  readonly allItems: quiz.QuizItemDTO[];
  readonly selectedGuideId: string;
  readonly isCompactViewport: boolean;
  workspaceMode: WorkspaceMode;
  activeRightTab: string;
  rightPaneOpen: boolean;
  leftPaneOpen: boolean;
  clearSelectedLines(): void;
  applySegmentRange(segmentStr: string, syncUrlFlag?: boolean): void;
  syncUrl(replace?: boolean): void;
  selectGuide(
    id: string,
    options?: { preservePractice?: boolean; preserveAnchor?: boolean; skipUrlSync?: boolean }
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
    makeAutoObservable<
      PracticeStore,
      'host' | 'practiceSession' | 'getPracticeHistoryRecord'
    >(
      this,
      {
        host: false,
        practiceSession: false,
        getPracticeHistoryRecord: false
      },
      { autoBind: true }
    );
  }

  loadPrefs() {
    this.practiceSession.filter = parseDeckFilter(readStorage(PREF_KEYS.practiceFilter));
    this.practiceSession.shuffled = readStorage(PREF_KEYS.practiceShuffled) === 'true';
    this.practiceAnchorTiming = parseAnchorTiming(readStorage(PREF_KEYS.practiceAnchorTiming));
  }

  async loadHistory() {
    const history = await this.host.backend.loadPracticeHistory();
    runInAction(() => {
      this.practiceHistory = history;
    });
  }

  replaceHistory(next: Record<string, practice.PracticeRecordDTO>) {
    this.practiceHistory = next;
    savePracticeHistory(next);
  }

  resetHistory() {
    this.practiceHistory = {};
  }

  onGraphLoaded(activeGraph: graph.GraphDTO) {
    this.practiceFilterScopes = [];
    this.practiceTourName = activeGraph.tours?.[0]?.name || '';
    if (
      this.practiceScope === 'tour' &&
      (!activeGraph.tours || activeGraph.tours.length === 0)
    ) {
      this.practiceScope = 'guide';
    }
  }

  /** Keeps the choices that still exist after the open graph changes. */
  onGraphRefreshed(activeGraph: graph.GraphDTO) {
    const scopes = activeGraph.scopes || [];
    this.practiceFilterScopes = this.practiceFilterScopes.filter((sc) => scopes.includes(sc));
    const tours = activeGraph.tours || [];
    if (this.practiceScope === 'tour' && tours.length === 0) {
      this.practiceScope = 'guide';
      this.practiceTourName = '';
    } else if (tours.length > 0 && !tours.some((t) => t.name === this.practiceTourName)) {
      this.practiceTourName = tours[0].name;
    }
  }

  // --- Session Getters / Setters ---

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

  // --- Filtering & Stats ---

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

  // --- Deck Configuration & Session Lifecycle ---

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

    this.refreshPracticePool();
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
    this.refreshPracticePool();
  }

  refreshPracticePool() {
    if (!this.host.graph) {
      this.practicePool = [];
      return;
    }
    const scope = this.practiceScope;
    if (scope === 'tour') {
      const tours = this.host.graph.tours || [];
      if (!tours.some((t) => t.name === this.practiceTourName)) {
        this.practiceTourName = tours[0]?.name || '';
      }
    }

    const anchor = this.practiceAnchorGuideId || this.host.selectedGuideId;
    if (scope !== 'graph' && scope !== 'tour' && anchor) {
      this.practiceAnchorGuideId = anchor;
    }

    this.practicePool = buildPracticeDeck(this.host.graph, this.host.allItems, {
      scope,
      anchor_guide_id: anchor || '',
      tour_name: this.practiceTourName || '',
      filter_scopes: [...this.practiceFilterScopes]
    });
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
    this.refreshPracticePool();
  }

  async clearPracticeScopeFilters() {
    if (this.practiceFilterScopes.length === 0) return;
    this.practiceFilterScopes = [];
    this.refreshPracticePool();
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
    this.refreshPracticePool();
  }

  finishPracticeRun() {
    this.practiceSession.finishRun();
    this.practiceSourcePeeked = false;
  }

  async syncPracticeCardAnchor(force = false) {
    const current = this.practiceSession.currentCard;
    if (!current) {
      this.host.clearSelectedLines();
      return;
    }

    const shouldReveal =
      force ||
      this.practiceAnchorTiming === 'always' ||
      this.practiceSession.checked ||
      this.practiceSourcePeeked;

    if (!shouldReveal) {
      this.host.clearSelectedLines();
      return;
    }

    if (current.guide_id && current.guide_id !== this.host.selectedGuideId) {
      await this.host.selectGuide(current.guide_id, {
        preservePractice: true,
        preserveAnchor: true,
        skipUrlSync: true
      });
    }

    if (current.segment) {
      this.host.applySegmentRange(current.segment, false);
    } else {
      this.host.clearSelectedLines();
    }
  }

  async peekPracticeSource() {
    this.practiceSourcePeeked = true;
    await this.syncPracticeCardAnchor(true);
    if (this.host.isCompactViewport) {
      this.host.rightPaneOpen = false;
    }
  }

  async jumpToPracticeCardSource(item: quiz.QuizItemDTO) {
    if (!item) return;
    this.host.workspaceMode = 'graph';
    if (item.guide_id && item.guide_id !== this.host.selectedGuideId) {
      await this.host.selectGuide(item.guide_id, {
        preservePractice: true,
        preserveAnchor: true,
        skipUrlSync: true
      });
    }
    if (item.segment) {
      this.host.applySegmentRange(item.segment, true);
    } else {
      this.host.clearSelectedLines();
      this.host.syncUrl(true);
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
    const next = await this.host.backend.recordPracticeAttempt(itemID, guideID, isCorrect);
    runInAction(() => {
      this.practiceHistory = next;
    });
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

  async giveUpPracticeCard() {
    const card = this.practiceSession.giveUp();
    if (card) {
      await this.syncPracticeCardAnchor(true);
      await this.persistPracticeAttempt(card.id, card.guide_id, false);
    }
  }
}
