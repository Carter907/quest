import { configure, makeAutoObservable, runInAction } from 'mobx';
import {
  parseMarkdownBlocksWithLines,
  type RenderedGuideBlock
} from './markdown';
import type { BundleManifest, graph, practice, quiz, quizzes } from './data/models';
import { FetchDataProvider, type DataProvider } from './data/provider';
import { buildPracticeDeck, computeLearningPath } from './data/graphAlgo';
import {
  PREF_KEYS,
  clearAllProgress,
  loadPracticeHistory,
  loadQuizHistory,
  parseProgressBackup,
  readStorage,
  recordPracticeAttempt,
  recordQuizAttempt,
  savePracticeHistory,
  saveQuizHistory,
  serializeProgressBackup,
  writeStorage
} from './data/storage';
import { buildRouteUrl, parseRoute, syncBrowserUrl, type AppRoute } from './router';
import {
  type RightTab,
  type PracticeScope,
  type WorkspaceMode,
  type GraphCenterView,
  type ThemeMode,
  type DeckStatusFilter,
  type QuizDeckFilter,
  type SessionStage,
  type QuizStage,
  type CardSnapshot,
  type QuizCardSnapshot,
  type AnchorTiming,
  type PracticeResultState,
  getQuizRecordKey
} from './stores/types';
import {
  PANEL_WIDTH_CONFIGS,
  RESIZABLE_PANEL_IDS,
  clampDragPanelWidth,
  createDefaultPanelWidths,
  getEffectiveViewportWidth,
  parseStoredPanelWidth,
  resolveWorkspacePanelWidths,
  type ResizablePanelId
} from './stores/panelWidths';
import { SessionRunner } from './stores/sessionRunner';

configure({ enforceActions: 'never' });

export type {
  RightTab,
  PracticeScope,
  WorkspaceMode,
  GraphCenterView,
  ThemeMode,
  DeckStatusFilter,
  QuizDeckFilter,
  SessionStage,
  QuizStage,
  CardSnapshot,
  QuizCardSnapshot,
  AnchorTiming,
  PracticeResultState,
  ResizablePanelId
};

function parseDeckFilter(raw: string | null): DeckStatusFilter {
  if (raw === 'unseen' || raw === 'needs_review' || raw === 'all') {
    return raw;
  }
  return 'all';
}

function parseAnchorTiming(raw: string | null): AnchorTiming {
  if (raw === 'always' || raw === 'after_check') {
    return raw;
  }
  return 'after_check';
}

class StudioState {
  private provider: DataProvider = new FetchDataProvider('/data');
  private allItems: quiz.QuizItemDTO[] = [];
  private applyingRoute = false;
  private initPromise: Promise<void> | null = null;

  // Loading & Manifest State
  loading: boolean = true;
  loadError: string = '';
  manifest: BundleManifest | null = null;
  graph: graph.GraphDTO | null = null;

  // Layout & Viewport State
  viewportWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280;
  isCompactViewport: boolean = false;
  workspaceMode: WorkspaceMode = 'graph';
  graphCenterView: GraphCenterView = 'reader';
  theme: ThemeMode = 'dark';
  panelWidths: Record<ResizablePanelId, number> = createDefaultPanelWidths();
  leftPaneOpen: boolean = true;
  rightPaneOpen: boolean = true;
  quizSidebarOpen: boolean = true;
  activeRightTab: RightTab = 'inspector';
  statusMessage: string = 'Loading graph...';
  showCommandPalette: boolean = false;

  // Persistent Metro Map View State (survives Reader <-> Map tab toggles)
  metroMapGraphKey: string = '';
  metroMapTransform: { x: number; y: number; scale: number } | null = null;
  metroMapEnabledScopes: string[] | null = null;
  metroMapExpandedStationIds: string[] = [];
  metroMapExpandAll: boolean = false;
  metroMapLocalMode: boolean = true;
  metroMapLastSelectedGuideId: string | null = null;

  // Selected Guide & Navigator State
  selectedGuideId: string = '';
  selectedGuide: graph.GuideDetailDTO | null = null;
  guideBodyLines: string[] = [];
  guideRenderedBlocks: RenderedGuideBlock[] = [];
  learningPath: string[] = [];
  quizItems: quiz.QuizItemDTO[] = [];

  // Segment Anchoring
  startLine: number | null = null;
  endLine: number | null = null;

  // Practice Runner State
  practiceHistory: Record<string, practice.PracticeRecordDTO> = {};
  practiceScope: PracticeScope = 'guide';
  practiceAnchorGuideId: string = '';
  practiceTourName: string = '';
  practiceFilterScopes: string[] = [];
  practicePool: quiz.QuizItemDTO[] = [];
  practiceAnchorTiming: AnchorTiming = 'after_check';
  practiceSourcePeeked: boolean = false;
  practiceSession = new SessionRunner();

  // Standalone Quizzes State
  standaloneQuizzes: quizzes.StandaloneQuizSummaryDTO[] = [];
  standaloneQuizzesError: string = '';
  selectedQuizId: string = '';
  selectedQuiz: quizzes.StandaloneQuizDetailDTO | null = null;
  quizHistory: Record<string, practice.QuizPracticeRecordDTO> = {};
  quizSession = new SessionRunner();

  // Zoom & UI Scaling State
  zoomLevel: number = 100;

  constructor() {
    makeAutoObservable<
      StudioState,
      | 'provider'
      | 'allItems'
      | 'applyingRoute'
      | 'initPromise'
      | 'getQuizHistoryRecord'
      | 'getPracticeHistoryRecord'
    >(
      this,
      {
        provider: false,
        allItems: false,
        applyingRoute: false,
        initPromise: false,
        practiceSession: false,
        quizSession: false,
        getQuizHistoryRecord: false,
        getPracticeHistoryRecord: false
      },
      { autoBind: true }
    );
  }

  /** Stable per-origin namespace for sidebar UI state. */
  get storageNamespace(): string {
    return this.graph?.title || 'qst-web';
  }

  // --- Practice Session Getters / Setters ---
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

  // --- Quiz Session Getters / Setters ---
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

  // --- Initialization & Viewport ---

  get effectiveViewportWidth(): number {
    return getEffectiveViewportWidth(this.viewportWidth, this.zoomLevel);
  }

  get graphPanelWidths(): { leftWidth: number; rightWidth: number } {
    return resolveWorkspacePanelWidths({
      availableWidth: this.effectiveViewportWidth,
      leftPanel: {
        id: 'graphLeft',
        open: this.leftPaneOpen,
        width: this.panelWidths.graphLeft
      },
      rightPanel: {
        id: 'graphRight',
        open: this.rightPaneOpen,
        width: this.panelWidths.graphRight
      }
    });
  }

  get quizSidebarWidth(): number {
    return resolveWorkspacePanelWidths({
      availableWidth: this.effectiveViewportWidth,
      leftPanel: {
        id: 'quizLeft',
        open: this.quizSidebarOpen,
        width: this.panelWidths.quizLeft
      }
    }).leftWidth;
  }

  initPanelWidths() {
    const next = createDefaultPanelWidths();
    for (const panelId of RESIZABLE_PANEL_IDS) {
      const stored = readStorage(PANEL_WIDTH_CONFIGS[panelId].storageKey);
      next[panelId] = parseStoredPanelWidth(panelId, stored);
    }
    this.panelWidths = next;
  }

  setPanelWidth(panelId: ResizablePanelId, proposedWidth: number) {
    let oppositeOpenWidth = 0;
    if (panelId === 'graphLeft') {
      oppositeOpenWidth = this.rightPaneOpen ? this.graphPanelWidths.rightWidth : 0;
    } else if (panelId === 'graphRight') {
      oppositeOpenWidth = this.leftPaneOpen ? this.graphPanelWidths.leftWidth : 0;
    }
    const clamped = clampDragPanelWidth({
      panelId,
      proposedWidth,
      availableWidth: this.effectiveViewportWidth,
      oppositeOpenWidth
    });
    if (this.panelWidths[panelId] === clamped) return;
    this.panelWidths[panelId] = clamped;
    writeStorage(PANEL_WIDTH_CONFIGS[panelId].storageKey, String(clamped));
  }

  resetPanelWidth(panelId: ResizablePanelId) {
    const defaultWidth = PANEL_WIDTH_CONFIGS[panelId].defaultWidth;
    this.panelWidths[panelId] = defaultWidth;
    writeStorage(PANEL_WIDTH_CONFIGS[panelId].storageKey, String(defaultWidth));
  }

  setViewportWidth(width: number) {
    this.viewportWidth = width;
    const nextCompact = width < 1024;
    if (nextCompact !== this.isCompactViewport) {
      this.isCompactViewport = nextCompact;
      if (nextCompact) {
        this.leftPaneOpen = false;
        this.rightPaneOpen = false;
        this.quizSidebarOpen = false;
      } else {
        this.leftPaneOpen = true;
        this.rightPaneOpen = true;
        if (this.quizSession.stage !== 'running') {
          this.quizSidebarOpen = true;
        }
      }
    }
  }

  toggleLeftPane() {
    const next = !this.leftPaneOpen;
    this.leftPaneOpen = next;
    if (next && this.isCompactViewport) {
      this.rightPaneOpen = false;
    }
  }

  toggleRightPane() {
    const next = !this.rightPaneOpen;
    this.rightPaneOpen = next;
    if (next && this.isCompactViewport) {
      this.leftPaneOpen = false;
    }
  }

  toggleQuizSidebar() {
    if (this.quizSession.stage === 'running') return;
    this.quizSidebarOpen = !this.quizSidebarOpen;
  }

  closeMobileDrawers() {
    if (this.isCompactViewport) {
      this.leftPaneOpen = false;
      this.rightPaneOpen = false;
      this.quizSidebarOpen = false;
    }
  }

  async init() {
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = (async () => {
      runInAction(() => {
        if (typeof window !== 'undefined') {
          this.viewportWidth = window.innerWidth;
          const compact = window.innerWidth < 1024;
          this.isCompactViewport = compact;
          if (compact) {
            this.leftPaneOpen = false;
            this.rightPaneOpen = false;
            this.quizSidebarOpen = false;
          }
        }
        this.initTheme();
        this.initZoom();
        this.initPanelWidths();
        this.initPreferences();
        this.practiceHistory = loadPracticeHistory();
        this.quizHistory = loadQuizHistory();
      });
      await this.loadBundle();
    })();
    return this.initPromise;
  }

  async loadBundle(forceReload = false) {
    runInAction(() => {
      this.loading = true;
      this.loadError = '';
      this.statusMessage = 'Loading knowledge graph...';
    });
    if (forceReload) {
      this.provider.clearCache();
    }

    try {
      const [manifest, items] = await Promise.all([
        this.provider.loadManifest(),
        this.provider.loadAllItems()
      ]);

      runInAction(() => {
        this.manifest = manifest;
        this.graph = manifest.graph;
        this.allItems = items;
        this.standaloneQuizzes = manifest.standalone_quizzes || [];
        this.standaloneQuizzesError = '';
        this.practiceFilterScopes = [];
        this.practiceTourName = this.graph.tours?.[0]?.name || '';
        if (this.practiceScope === 'tour' && (!this.graph.tours || this.graph.tours.length === 0)) {
          this.practiceScope = 'guide';
        }
        if (typeof document !== 'undefined' && this.graph.title) {
          document.title = this.graph.title;
        }
      });

      const initialRoute: AppRoute =
        typeof window !== 'undefined'
          ? parseRoute(window.location.pathname, window.location.search)
          : { mode: 'graph' };

      await this.applyRoute(initialRoute, true);

      runInAction(() => {
        if (this.graph) {
          this.statusMessage = `Loaded "${this.graph.title}" (${this.graph.guides.length} guides)`;
        }
      });
    } catch (err: any) {
      runInAction(() => {
        this.loadError = err?.message || String(err);
        this.statusMessage = `Error: ${this.loadError}`;
      });
    } finally {
      runInAction(() => {
        this.loading = false;
      });
    }
  }

  async handlePopState() {
    if (!this.graph || typeof window === 'undefined') return;
    const route = parseRoute(window.location.pathname, window.location.search);
    await this.applyRoute(route, false);
  }

  private async applyRoute(route: AppRoute, replaceUrl: boolean) {
    if (!this.graph) return;
    this.applyingRoute = true;
    try {
      if (route.mode === 'quizzes') {
        this.workspaceMode = 'quizzes';
        if (this.standaloneQuizzes.length > 0) {
          const targetQuiz =
            route.quizId && this.standaloneQuizzes.some((q) => q.id === route.quizId)
              ? route.quizId
              : this.standaloneQuizzes[0].id;
          await this.selectStandaloneQuiz(targetQuiz, { skipUrlSync: true });
        }
        // Ensure a default guide is still ready when switching back to Graph mode
        if (!this.selectedGuideId && this.graph.guides.length > 0) {
          await this.selectGuide(this.graph.guides[0].id, { skipUrlSync: true });
        }
        if (replaceUrl) {
          this.syncUrl(true);
        }
        return;
      }

      this.workspaceMode = 'graph';
      this.graphCenterView = route.view === 'map' ? 'map' : 'reader';
      const guides = this.graph.guides || [];
      if (guides.length > 0) {
        const targetGuide =
          route.guideId && guides.some((g) => g.id === route.guideId)
            ? route.guideId
            : guides[0].id;
        await this.selectGuide(targetGuide, { skipUrlSync: true });

        if (route.startLine !== undefined) {
          runInAction(() => {
            const maxLine = Math.max(1, this.guideBodyLines.length);
            const s = Math.min(route.startLine!, maxLine);
            const e =
              route.endLine !== undefined && route.endLine >= s
                ? Math.min(route.endLine, maxLine)
                : s;
            this.startLine = s;
            this.endLine = e;
          });
        }
      } else {
        runInAction(() => {
          this.selectedGuideId = '';
          this.selectedGuide = null;
          this.guideBodyLines = [];
          this.guideRenderedBlocks = [];
          this.learningPath = [];
          this.quizItems = [];
          this.practicePool = [];
        });
      }

      if (replaceUrl) {
        this.syncUrl(true);
      }
    } finally {
      this.applyingRoute = false;
    }
  }

  private syncUrl(replace = false) {
    if (this.applyingRoute) return;
    if (this.workspaceMode === 'quizzes') {
      syncBrowserUrl({ mode: 'quizzes', quizId: this.selectedQuizId || undefined }, replace);
      return;
    }
    syncBrowserUrl(
      {
        mode: 'graph',
        guideId: this.selectedGuideId || undefined,
        startLine: this.startLine ?? undefined,
        endLine: this.endLine ?? undefined,
        view: this.graphCenterView === 'map' ? 'map' : undefined
      },
      replace
    );
  }

  getShareableUrl(): string {
    const route: AppRoute =
      this.workspaceMode === 'quizzes'
        ? { mode: 'quizzes', quizId: this.selectedQuizId || undefined }
        : {
            mode: 'graph',
            guideId: this.selectedGuideId || undefined,
            startLine: this.startLine ?? undefined,
            endLine: this.endLine ?? undefined,
            view: this.graphCenterView === 'map' ? 'map' : undefined
          };
    const path = buildRouteUrl(route);
    if (typeof window !== 'undefined' && window.location) {
      return `${window.location.origin}${path}`;
    }
    return path;
  }

  async copyCurrentLink(): Promise<boolean> {
    const url = this.getShareableUrl();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        this.statusMessage = 'Copied link to clipboard';
        return true;
      }
    } catch {
      // fall through
    }
    this.statusMessage = `Link: ${url}`;
    return false;
  }

  // --- Preferences & Zoom ---

  initPreferences() {
    this.practiceSession.filter = parseDeckFilter(readStorage(PREF_KEYS.practiceFilter));
    this.practiceSession.shuffled = readStorage(PREF_KEYS.practiceShuffled) === 'true';
    this.practiceAnchorTiming = parseAnchorTiming(readStorage(PREF_KEYS.practiceAnchorTiming));
    this.quizSession.filter = parseDeckFilter(readStorage(PREF_KEYS.quizFilter));
    this.quizSession.shuffled = readStorage(PREF_KEYS.quizShuffled) === 'true';
  }

  initZoom() {
    const saved = readStorage(PREF_KEYS.uiZoom);
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed >= 70 && parsed <= 200) {
        this.zoomLevel = parsed;
      }
    }
    this.applyZoom();
  }

  zoomIn() {
    if (this.zoomLevel < 200) {
      this.zoomLevel = Math.min(200, this.zoomLevel + 10);
      this.applyZoom();
    }
  }

  zoomOut() {
    if (this.zoomLevel > 70) {
      this.zoomLevel = Math.max(70, this.zoomLevel - 10);
      this.applyZoom();
    }
  }

  resetZoom() {
    this.zoomLevel = 100;
    this.applyZoom();
  }

  applyZoom() {
    if (typeof document !== 'undefined' && document.documentElement) {
      (document.documentElement.style as any).zoom = `${this.zoomLevel}%`;
    }
    writeStorage(PREF_KEYS.uiZoom, this.zoomLevel.toString());
  }

  // --- Theme Management ---

  initTheme() {
    const saved = readStorage(PREF_KEYS.theme);
    this.theme = saved === 'light' ? 'light' : 'dark';
    this.applyTheme();
  }

  applyTheme() {
    if (typeof document !== 'undefined' && document.documentElement) {
      if (this.theme === 'light') {
        document.documentElement.dataset.theme = 'light';
        document.documentElement.style.colorScheme = 'light';
      } else {
        delete document.documentElement.dataset.theme;
        document.documentElement.style.colorScheme = 'dark';
      }
    }
    writeStorage(PREF_KEYS.theme, this.theme);
  }

  setTheme(mode: ThemeMode) {
    if (this.theme === mode) return;
    this.theme = mode;
    this.applyTheme();
  }

  toggleTheme() {
    this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
  }

  // --- Graph Center View & Metro Map State ---

  setGraphCenterView(view: GraphCenterView) {
    if (this.graphCenterView === view) return;
    this.graphCenterView = view;
    this.syncUrl(false);
  }

  resetMetroMapState(graphKey: string) {
    this.metroMapGraphKey = graphKey;
    this.metroMapTransform = null;
    this.metroMapEnabledScopes = null;
    this.metroMapExpandedStationIds = [];
    this.metroMapExpandAll = false;
    this.metroMapLocalMode = true;
    this.metroMapLastSelectedGuideId = this.selectedGuideId || null;
  }

  // --- Progress Export / Import / Reset ---

  exportProgressFile() {
    const jsonText = serializeProgressBackup(
      this.graph?.title || 'quest-graph',
      this.practiceHistory,
      this.quizHistory
    );
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const slug = (this.graph?.title || 'quest-graph')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'qst'}-progress.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    this.statusMessage = 'Exported study progress JSON';
  }

  importProgressText(rawText: string): { ok: boolean; message: string } {
    try {
      const parsed = parseProgressBackup(rawText);
      const mergedPractice = { ...this.practiceHistory, ...parsed.practiceHistory };
      const mergedQuiz = { ...this.quizHistory, ...parsed.quizHistory };
      this.practiceHistory = mergedPractice;
      this.quizHistory = mergedQuiz;
      savePracticeHistory(mergedPractice);
      saveQuizHistory(mergedQuiz);
      const msg = `Imported progress (${parsed.practiceCount} practice, ${parsed.quizCount} quiz records)`;
      this.statusMessage = msg;
      return { ok: true, message: msg };
    } catch (err: any) {
      const msg = `Import failed: ${err?.message || err}`;
      this.statusMessage = msg;
      return { ok: false, message: msg };
    }
  }

  resetAllProgress() {
    clearAllProgress();
    this.practiceHistory = {};
    this.quizHistory = {};
    this.statusMessage = 'Cleared local study progress';
  }

  // --- Workspace Mode & Standalone Quizzes ---

  setWorkspaceMode(mode: WorkspaceMode) {
    if (this.workspaceMode === mode) return;
    this.workspaceMode = mode;
    if (mode === 'quizzes' && !this.selectedQuizId && this.standaloneQuizzes.length > 0) {
      void this.selectStandaloneQuiz(this.standaloneQuizzes[0].id);
    } else {
      this.syncUrl(false);
    }
  }

  async reloadStandaloneQuizzes() {
    await this.loadBundle(true);
  }

  async selectStandaloneQuiz(quizID: string, options?: { skipUrlSync?: boolean }) {
    if (!quizID) return;
    try {
      runInAction(() => {
        this.standaloneQuizzesError = '';
        this.selectedQuizId = quizID;
      });
      const detail = await this.provider.loadStandaloneQuiz(quizID);
      runInAction(() => {
        this.selectedQuiz = detail;
        this.quizSidebarOpen = !this.isCompactViewport;
        this.quizSession.resetToOverview();
      });
      if (!options?.skipUrlSync) {
        this.syncUrl(false);
      }
    } catch (err: any) {
      runInAction(() => {
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
        this.standaloneQuizzesError = err?.message || String(err);
        this.statusMessage = `Failed to load quiz: ${this.standaloneQuizzesError}`;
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
    this.quizSidebarOpen = false;
  }

  restartQuizRun() {
    if (!this.quizSession.restartRun()) return;
    this.quizSidebarOpen = false;
  }

  retryMissedQuestions() {
    if (!this.selectedQuiz) return;
    if (!this.quizSession.retryMissed(this.selectedQuiz.items)) return;
    this.quizSidebarOpen = false;
  }

  exitQuizRun() {
    this.quizSession.exitRun();
    if (!this.isCompactViewport) {
      this.quizSidebarOpen = true;
    }
  }

  finishQuizRun() {
    this.quizSession.finishRun();
    if (!this.isCompactViewport) {
      this.quizSidebarOpen = true;
    }
  }

  nextQuizCard() {
    this.quizSession.nextCard();
  }

  prevQuizCard() {
    this.quizSession.prevCard();
  }

  private persistQuizAttempt(itemID: string, isCorrect: boolean) {
    this.quizHistory = recordQuizAttempt(this.quizHistory, this.selectedQuizId, itemID, isCorrect);
  }

  async submitQuizAnswer() {
    const outcome = await this.quizSession.submitAnswer();
    if (outcome.kind === 'recorded') {
      this.persistQuizAttempt(outcome.card.id, outcome.isCorrect);
    }
  }

  async selfGradeQuizEssay(understood: boolean) {
    const card = this.quizSession.selfGradeEssay(understood);
    if (card) {
      this.persistQuizAttempt(card.id, understood);
    }
  }

  async jumpToRelatedGuide(guideID: string) {
    if (!guideID) return;
    this.workspaceMode = 'graph';
    await this.selectGuide(guideID);
  }

  // --- Guide Selection & Segment Anchoring ---

  private parseSegmentBounds(segmentStr: string): [number, number] | null {
    const trimmed = (segmentStr || '').trim();
    if (!trimmed || trimmed === 'ALL') {
      return null;
    }
    const maxLine = Math.max(1, this.guideBodyLines.length);
    if (trimmed === '1-1' && maxLine > 1) {
      return null;
    }
    const parts = trimmed.split('-');
    const s = parseInt(parts[0], 10);
    const e = parts.length > 1 ? parseInt(parts[1], 10) : s;
    if (!isNaN(s) && s >= 1) {
      const start = Math.min(s, maxLine);
      const end = !isNaN(e) && e >= start ? Math.min(e, maxLine) : start;
      return [start, end];
    }
    return null;
  }

  applySegmentRange(segmentStr: string, syncUrlFlag = false) {
    const bounds = this.parseSegmentBounds(segmentStr);
    if (bounds) {
      this.startLine = bounds[0];
      this.endLine = bounds[1];
    } else {
      this.startLine = null;
      this.endLine = null;
    }
    if (syncUrlFlag) {
      this.syncUrl(true);
    }
  }

  clearLineAnchor() {
    this.startLine = null;
    this.endLine = null;
    this.syncUrl(true);
  }

  async selectGuide(
    id: string,
    options?: { preservePractice?: boolean; preserveAnchor?: boolean; skipUrlSync?: boolean }
  ) {
    if (!this.graph || !id) return;
    const preservePractice = options?.preservePractice ?? false;
    const preserveAnchor = options?.preserveAnchor ?? false;

    const practiceRunning = this.practiceSession.stage === 'running';
    runInAction(() => {
      this.selectedGuideId = id;
      if (!preserveAnchor) {
        this.startLine = null;
        this.endLine = null;
      }
      if (!preservePractice && !practiceRunning) {
        this.practiceAnchorGuideId = id;
      }
      if (this.isCompactViewport && !preservePractice) {
        this.leftPaneOpen = false;
      }
    });

    try {
      const guideDetail = await this.provider.loadGuide(id);
      runInAction(() => {
        this.selectedGuide = guideDetail;
        this.guideBodyLines = guideDetail?.body ? guideDetail.body.split('\n') : [];
        this.guideRenderedBlocks = parseMarkdownBlocksWithLines(guideDetail?.body || '');
        this.quizItems = this.allItems.filter((it) => it.guide_id === id);
        this.learningPath = this.graph ? computeLearningPath(id, this.graph.guides) : [];

        if (
          !preservePractice &&
          !practiceRunning &&
          this.practiceScope !== 'graph' &&
          this.practiceScope !== 'tour'
        ) {
          if (this.practiceSession.stage === 'summary') {
            this.practiceSession.exitRun();
          }
          this.refreshPracticePool();
        }
      });

      if (!options?.skipUrlSync && !preservePractice) {
        this.syncUrl(false);
      }
    } catch (err: any) {
      this.statusMessage = `Failed to load guide: ${err?.message || err}`;
    }
  }

  doesBlockOverlapSelection(blk: RenderedGuideBlock): boolean {
    if (this.startLine === null) return false;
    const selStart = this.startLine;
    const selEnd = this.endLine !== null ? this.endLine : this.startLine;
    return blk.startLine <= selEnd && blk.endLine >= selStart;
  }

  isLineInSelectedRange(lineNum: number): boolean {
    if (this.startLine === null) return false;
    const selEnd = this.endLine !== null ? this.endLine : this.startLine;
    return lineNum >= this.startLine && lineNum <= selEnd;
  }

  handleBlockAnchorClick(blk: RenderedGuideBlock, e: { shiftKey: boolean }) {
    if (e.shiftKey && this.startLine !== null) {
      const curEnd = this.endLine ?? this.startLine;
      this.startLine = Math.min(this.startLine, blk.startLine);
      this.endLine = Math.max(curEnd, blk.endLine);
    } else {
      this.startLine = blk.startLine;
      this.endLine = blk.endLine;
    }
    this.syncUrl(true);
  }

  getActiveSegment(): string {
    if (this.startLine !== null && this.endLine !== null) {
      return `${this.startLine}-${this.endLine}`;
    }
    if (this.startLine !== null) {
      return `${this.startLine}-${this.startLine}`;
    }
    const maxLine = Math.max(1, this.guideBodyLines.length);
    return `1-${maxLine}`;
  }

  // --- PRACTICE RUNNER METHODS ---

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
    this.activeRightTab = 'practice';
    this.rightPaneOpen = true;
    if (this.isCompactViewport) {
      this.leftPaneOpen = false;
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
    } else if (!this.practiceAnchorGuideId && this.selectedGuideId) {
      this.practiceAnchorGuideId = this.selectedGuideId;
    }

    this.refreshPracticePool();
  }

  async setPracticeScope(scope: PracticeScope, anchorGuideId?: string) {
    this.practiceScope = scope;
    if (anchorGuideId) {
      this.practiceAnchorGuideId = anchorGuideId;
    } else if (scope !== 'graph' && scope !== 'tour' && this.selectedGuideId) {
      this.practiceAnchorGuideId = this.selectedGuideId;
    }
    if (this.practiceSession.stage !== 'overview') {
      this.practiceSession.exitRun();
    }
    this.refreshPracticePool();
  }

  refreshPracticePool() {
    if (!this.graph) {
      this.practicePool = [];
      return;
    }
    const scope = this.practiceScope;
    if (scope === 'tour') {
      const tours = this.graph.tours || [];
      if (!tours.some((t) => t.name === this.practiceTourName)) {
        this.practiceTourName = tours[0]?.name || '';
      }
    }

    const anchor = this.practiceAnchorGuideId || this.selectedGuideId;
    if (scope !== 'graph' && scope !== 'tour' && anchor) {
      this.practiceAnchorGuideId = anchor;
    }

    this.practicePool = buildPracticeDeck(this.graph, this.allItems, {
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
      this.selectedGuideId
    ) {
      this.practiceAnchorGuideId = this.selectedGuideId;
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
      this.startLine = null;
      this.endLine = null;
      return;
    }

    const shouldReveal =
      force ||
      this.practiceAnchorTiming === 'always' ||
      this.practiceSession.checked ||
      this.practiceSourcePeeked;

    if (!shouldReveal) {
      this.startLine = null;
      this.endLine = null;
      return;
    }

    if (current.guide_id && current.guide_id !== this.selectedGuideId) {
      await this.selectGuide(current.guide_id, {
        preservePractice: true,
        preserveAnchor: true,
        skipUrlSync: true
      });
    }

    if (current.segment) {
      this.applySegmentRange(current.segment, false);
    } else {
      this.startLine = null;
      this.endLine = null;
    }
  }

  async peekPracticeSource() {
    this.practiceSourcePeeked = true;
    await this.syncPracticeCardAnchor(true);
    if (this.isCompactViewport) {
      this.rightPaneOpen = false;
    }
  }

  async jumpToPracticeCardSource(item: quiz.QuizItemDTO) {
    if (!item) return;
    this.workspaceMode = 'graph';
    if (item.guide_id && item.guide_id !== this.selectedGuideId) {
      await this.selectGuide(item.guide_id, {
        preservePractice: true,
        preserveAnchor: true,
        skipUrlSync: true
      });
    }
    if (item.segment) {
      this.applySegmentRange(item.segment, true);
    } else {
      this.startLine = null;
      this.endLine = null;
      this.syncUrl(true);
    }
    if (this.isCompactViewport) {
      this.rightPaneOpen = false;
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

  private persistPracticeAttempt(itemID: string, guideID: string, isCorrect: boolean) {
    this.practiceHistory = recordPracticeAttempt(this.practiceHistory, itemID, guideID, isCorrect);
  }

  async submitPracticeAnswer() {
    const outcome = await this.practiceSession.submitAnswer();
    if (outcome.kind === 'recorded') {
      await this.syncPracticeCardAnchor(true);
      this.persistPracticeAttempt(outcome.card.id, outcome.card.guide_id, outcome.isCorrect);
    }
  }

  async selfGradeEssay(understood: boolean) {
    const card = this.practiceSession.selfGradeEssay(understood);
    if (card) {
      await this.syncPracticeCardAnchor(true);
      this.persistPracticeAttempt(card.id, card.guide_id, understood);
    }
  }

  handleStudyKeydown(e: KeyboardEvent): boolean {
    if (this.showCommandPalette || !this.graph) return false;

    if (this.workspaceMode === 'quizzes' && this.quizSession.stage === 'running') {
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

    if (
      this.workspaceMode === 'graph' &&
      this.rightPaneOpen &&
      this.activeRightTab === 'practice' &&
      this.practiceSession.stage === 'running'
    ) {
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

    return false;
  }
}

export const studio = new StudioState();
