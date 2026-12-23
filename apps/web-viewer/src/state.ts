import { configure, makeAutoObservable, runInAction } from 'mobx';
import {
  parseMarkdownBlocksWithLines,
  type RenderedGuideBlock
} from '@qst/ui/markdown';
import type { BundleManifest, graph, quiz } from '@qst/ui/models';
import type { QstAppState, QstBackend } from '@qst/ui/backend';
import { computeLearningPath } from '@qst/ui/stores/graphAlgo';
import {
  clearAllProgress,
  parseProgressBackup,
  serializeProgressBackup
} from '@qst/ui/storage';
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
  type PracticeResultState
} from '@qst/ui/stores/types';
import { type ResizablePanelId } from '@qst/ui/stores/panelWidths';
import { LayoutStore } from '@qst/ui/stores/layoutStore';
import { PracticeStore } from '@qst/ui/stores/practiceStore';
import { QuizStore } from '@qst/ui/stores/quizStore';
import { CurriculumStore } from '@qst/ui/stores/curriculumStore';
import { FetchDataProvider, type DataProvider } from './data/provider';
import { StaticWebBackend } from './backend/staticWebBackend';
import { buildRouteUrl, parseRoute, syncBrowserUrl, type AppRoute } from './router';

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

class StudioState implements QstAppState {
  private provider: DataProvider = new FetchDataProvider('/data');
  readonly backend: QstBackend = new StaticWebBackend(this.provider);
  private allItems: quiz.QuizItemDTO[] = [];
  private applyingRoute = false;
  private initPromise: Promise<void> | null = null;

  // Loading & Manifest State
  loading: boolean = true;
  loadError: string = '';
  manifest: BundleManifest | null = null;
  graph: graph.GraphDTO | null = null;

  // Global Shell State
  workspaceMode: WorkspaceMode = 'graph';
  statusMessage: string = 'Loading graph...';
  showCommandPalette: boolean = false;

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

  // Domain Sub-Stores
  readonly layout: LayoutStore;
  readonly practice: PracticeStore;
  readonly quiz: QuizStore;
  readonly curriculum: CurriculumStore;

  constructor() {
    const self = this;

    this.layout = new LayoutStore({
      get storageNamespace() {
        return self.storageNamespace;
      },
      get selectedGuideId() {
        return self.selectedGuideId;
      },
      isQuizRunning: () => self.quiz.quizStage === 'running',
      onGraphCenterViewChange: () => self.syncUrl(false)
    });

    this.practice = new PracticeStore({
      get backend() {
        return self.backend;
      },
      get graph() {
        return self.graph;
      },
      get allItems() {
        return self.allItems;
      },
      get selectedGuideId() {
        return self.selectedGuideId;
      },
      get isCompactViewport() {
        return self.layout.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      set workspaceMode(v) {
        self.workspaceMode = v;
      },
      get activeRightTab() {
        return self.layout.activeRightTab;
      },
      set activeRightTab(v) {
        self.layout.activeRightTab = v;
      },
      get rightPaneOpen() {
        return self.layout.rightPaneOpen;
      },
      set rightPaneOpen(v) {
        self.layout.rightPaneOpen = v;
      },
      get leftPaneOpen() {
        return self.layout.leftPaneOpen;
      },
      set leftPaneOpen(v) {
        self.layout.leftPaneOpen = v;
      },
      get startLine() {
        return self.startLine;
      },
      set startLine(v) {
        self.startLine = v;
      },
      get endLine() {
        return self.endLine;
      },
      set endLine(v) {
        self.endLine = v;
      },
      applySegmentRange: (seg, syncFlag) => self.applySegmentRange(seg, syncFlag),
      syncUrl: (replace) => self.syncUrl(replace),
      selectGuide: (id, opts) => self.selectGuide(id, opts)
    });

    this.quiz = new QuizStore({
      get backend() {
        return self.backend;
      },
      get isCompactViewport() {
        return self.layout.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      set workspaceMode(v) {
        self.workspaceMode = v;
      },
      get quizSidebarOpen() {
        return self.layout.quizSidebarOpen;
      },
      set quizSidebarOpen(v) {
        self.layout.quizSidebarOpen = v;
      },
      setStatusMessage: (msg) => {
        self.statusMessage = msg;
      },
      syncUrl: (replace) => self.syncUrl(replace),
      reloadBundle: () => self.loadBundle(true),
      selectGuide: (id) => self.selectGuide(id)
    });

    this.curriculum = new CurriculumStore({
      get backend() {
        return self.backend;
      },
      get allItems() {
        return self.allItems;
      },
      get practiceHistory() {
        return self.practice.practiceHistory;
      },
      get quizHistory() {
        return self.quiz.quizHistory;
      },
      get isCompactViewport() {
        return self.layout.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      set workspaceMode(v) {
        self.workspaceMode = v;
      },
      get curriculumSidebarOpen() {
        return self.layout.curriculumSidebarOpen;
      },
      set curriculumSidebarOpen(v) {
        self.layout.curriculumSidebarOpen = v;
      },
      get activeCurriculumTab() {
        return self.layout.activeCurriculumTab;
      },
      set activeCurriculumTab(v) {
        self.layout.activeCurriculumTab = v;
      },
      setStatusMessage: (msg) => {
        self.statusMessage = msg;
      },
      syncUrl: (replace) => self.syncUrl(replace),
      selectGuide: (id) => self.selectGuide(id),
      selectStandaloneQuiz: (id) => self.quiz.selectStandaloneQuiz(id)
    });

    makeAutoObservable<
      StudioState,
      | 'provider'
      | 'backend'
      | 'allItems'
      | 'applyingRoute'
      | 'initPromise'
      | 'layout'
      | 'practice'
      | 'quiz'
      | 'curriculum'
    >(
      this,
      {
        provider: false,
        backend: false,
        allItems: false,
        applyingRoute: false,
        initPromise: false,
        layout: false,
        practice: false,
        quiz: false,
        curriculum: false
      },
      { autoBind: true }
    );
  }

  /** Stable per-origin namespace for sidebar UI state. */
  get storageNamespace(): string {
    return this.graph?.title || 'qst-web';
  }

  // --- Initialization & Bundle Loading ---

  async init() {
    if (this.initPromise) {
      return this.initPromise;
    }
    this.initPromise = (async () => {
      runInAction(() => {
        this.layout.initViewportAndPrefs();
        this.practice.loadPrefs();
        this.quiz.loadPrefs();
      });
      await Promise.all([
        this.practice.loadHistory(),
        this.quiz.loadHistory(),
        this.curriculum.loadHistory(),
        this.loadBundle()
      ]);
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
        this.quiz.setStandaloneQuizzes(manifest.standalone_quizzes || []);
        this.curriculum.setSummaries(manifest.curriculums || []);
        this.practice.onGraphLoaded(manifest.graph);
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

  // --- URL Routing ---

  async handlePopState() {
    if (!this.graph || typeof window === 'undefined') return;
    const route = parseRoute(window.location.pathname, window.location.search);
    await this.applyRoute(route, false);
  }

  private async applyRoute(route: AppRoute, replaceUrl: boolean) {
    if (!this.graph) return;
    this.applyingRoute = true;
    try {
      if (route.mode === 'curriculums') {
        if (this.curriculum.curriculums.length > 0) {
          this.workspaceMode = 'curriculums';
          const targetCurr =
            route.curriculumId &&
            this.curriculum.curriculums.some((c) => c.id === route.curriculumId)
              ? route.curriculumId
              : this.curriculum.curriculums[0].id;
          await this.curriculum.selectCurriculum(targetCurr, {
            unitId: route.unitId,
            skipUrlSync: true
          });
          if (!this.selectedGuideId && this.graph.guides.length > 0) {
            await this.selectGuide(this.graph.guides[0].id, { skipUrlSync: true });
          }
          if (replaceUrl) {
            this.syncUrl(true);
          }
          return;
        }
      }

      if (route.mode === 'quizzes') {
        this.workspaceMode = 'quizzes';
        if (this.quiz.standaloneQuizzes.length > 0) {
          const targetQuiz =
            route.quizId && this.quiz.standaloneQuizzes.some((q) => q.id === route.quizId)
              ? route.quizId
              : this.quiz.standaloneQuizzes[0].id;
          await this.quiz.selectStandaloneQuiz(targetQuiz, { skipUrlSync: true });
        }
        if (!this.selectedGuideId && this.graph.guides.length > 0) {
          await this.selectGuide(this.graph.guides[0].id, { skipUrlSync: true });
        }
        if (replaceUrl) {
          this.syncUrl(true);
        }
        return;
      }

      const graphRoute = route.mode === 'graph' ? route : { mode: 'graph' as const };
      this.workspaceMode = 'graph';
      this.layout.graphCenterView = graphRoute.view === 'map' ? 'map' : 'reader';
      const guides = this.graph.guides || [];
      if (guides.length > 0) {
        const targetGuide =
          graphRoute.guideId && guides.some((g) => g.id === graphRoute.guideId)
            ? graphRoute.guideId
            : guides[0].id;
        await this.selectGuide(targetGuide, { skipUrlSync: true });

        if (graphRoute.startLine !== undefined) {
          runInAction(() => {
            const maxLine = Math.max(1, this.guideBodyLines.length);
            const s = Math.min(graphRoute.startLine!, maxLine);
            const e =
              graphRoute.endLine !== undefined && graphRoute.endLine >= s
                ? Math.min(graphRoute.endLine, maxLine)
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
          this.practice.practicePool = [];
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
    if (this.workspaceMode === 'curriculums') {
      syncBrowserUrl(
        {
          mode: 'curriculums',
          curriculumId: this.curriculum.selectedCurriculumId || undefined,
          unitId: this.curriculum.selectedUnitId || undefined
        },
        replace
      );
      return;
    }
    if (this.workspaceMode === 'quizzes') {
      syncBrowserUrl({ mode: 'quizzes', quizId: this.quiz.selectedQuizId || undefined }, replace);
      return;
    }
    syncBrowserUrl(
      {
        mode: 'graph',
        guideId: this.selectedGuideId || undefined,
        startLine: this.startLine ?? undefined,
        endLine: this.endLine ?? undefined,
        view: this.layout.graphCenterView === 'map' ? 'map' : undefined
      },
      replace
    );
  }

  getShareableUrl(): string {
    const route: AppRoute =
      this.workspaceMode === 'curriculums'
        ? {
            mode: 'curriculums',
            curriculumId: this.curriculum.selectedCurriculumId || undefined,
            unitId: this.curriculum.selectedUnitId || undefined
          }
        : this.workspaceMode === 'quizzes'
          ? { mode: 'quizzes', quizId: this.quiz.selectedQuizId || undefined }
          : {
              mode: 'graph',
              guideId: this.selectedGuideId || undefined,
              startLine: this.startLine ?? undefined,
              endLine: this.endLine ?? undefined,
              view: this.layout.graphCenterView === 'map' ? 'map' : undefined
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

  // --- Workspace Mode ---

  setWorkspaceMode(mode: WorkspaceMode) {
    if (this.workspaceMode === mode) return;
    this.workspaceMode = mode;
    if (
      mode === 'curriculums' &&
      !this.curriculum.selectedCurriculumId &&
      this.curriculum.curriculums.length > 0
    ) {
      void this.curriculum.selectCurriculum(this.curriculum.curriculums[0].id);
    } else if (
      mode === 'quizzes' &&
      !this.quiz.selectedQuizId &&
      this.quiz.standaloneQuizzes.length > 0
    ) {
      void this.quiz.selectStandaloneQuiz(this.quiz.standaloneQuizzes[0].id);
    } else {
      this.syncUrl(false);
    }
  }

  // --- Progress Export / Import / Reset ---

  exportProgressFile() {
    const jsonText = serializeProgressBackup(
      this.graph?.title || 'quest-graph',
      this.practice.practiceHistory,
      this.quiz.quizHistory,
      this.curriculum.curriculumChecks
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
      this.practice.replaceHistory({
        ...this.practice.practiceHistory,
        ...parsed.practiceHistory
      });
      this.quiz.replaceHistory({
        ...this.quiz.quizHistory,
        ...parsed.quizHistory
      });
      this.curriculum.replaceChecks({
        ...this.curriculum.curriculumChecks,
        ...parsed.curriculumChecks
      });
      const msg = `Imported progress (${parsed.practiceCount} practice, ${parsed.quizCount} quiz, ${parsed.curriculumCheckCount} curriculum checks)`;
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
    this.practice.resetHistory();
    this.quiz.resetHistory();
    this.curriculum.resetChecks();
    this.statusMessage = 'Cleared local study progress';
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

    const practiceRunning = this.practice.practiceSession.stage === 'running';
    runInAction(() => {
      this.selectedGuideId = id;
      if (!preserveAnchor) {
        this.startLine = null;
        this.endLine = null;
      }
      if (!preservePractice && !practiceRunning) {
        this.practice.practiceAnchorGuideId = id;
      }
      if (this.layout.isCompactViewport && !preservePractice) {
        this.layout.leftPaneOpen = false;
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
          this.practice.practiceScope !== 'graph' &&
          this.practice.practiceScope !== 'tour'
        ) {
          if (this.practice.practiceSession.stage === 'summary') {
            this.practice.practiceSession.exitRun();
          }
          this.practice.refreshPracticePool();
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

  // --- Global Study Keyboard Navigation ---

  handleStudyKeydown(e: KeyboardEvent): boolean {
    if (this.showCommandPalette || !this.graph) return false;

    if (this.workspaceMode === 'quizzes' && this.quiz.quizSession.stage === 'running') {
      return this.quiz.quizSession.handleStudyKeydown(e, {
        onSubmit: () => {
          void this.quiz.submitQuizAnswer();
        },
        onAdvance: () => {
          if (this.quiz.quizIndex < this.quiz.quizDeck.length - 1) {
            this.quiz.nextQuizCard();
          } else {
            this.quiz.finishQuizRun();
          }
        },
        onPrev: () => {
          this.quiz.prevQuizCard();
        }
      });
    }

    if (
      this.workspaceMode === 'graph' &&
      this.layout.rightPaneOpen &&
      this.layout.activeRightTab === 'practice' &&
      this.practice.practiceSession.stage === 'running'
    ) {
      return this.practice.practiceSession.handleStudyKeydown(e, {
        onSubmit: () => {
          void this.practice.submitPracticeAnswer();
        },
        onAdvance: () => {
          if (this.practice.practiceIndex < this.practice.practiceDeck.length - 1) {
            void this.practice.nextPracticeCard();
          } else {
            this.practice.finishPracticeRun();
          }
        },
        onPrev: () => {
          void this.practice.prevPracticeCard();
        }
      });
    }

    return false;
  }
}

export const studio = new StudioState();
