import { comparer, makeAutoObservable, reaction, runInAction } from 'mobx';
import {
  parseMarkdownBlocksWithLines,
  type RenderedGuideBlock
} from '../../markdown';
import type { GraphOverview, graph, journal, quiz } from '../../models';
import type { QstAppState, QstBackend } from '../../backend';
import { computeLearningPath } from '../graphAlgo';
import {
  clearAllProgress,
  parseProgressBackup,
  serializeProgressBackup
} from '../../storage';
import type { GraphCenterView, ViewerRightTab, WorkspaceMode } from '../types';
import {
  extendRanges,
  formatRanges,
  normalizeRanges,
  rangesOverlap,
  segmentToRanges,
  toFileBody,
  type LineRange
} from '../segments';
import { LayoutStore } from '../layoutStore';
import { PracticeStore } from '../practiceStore';
import { QuizStore } from '../quizStore';
import { CurriculumStore } from '../curriculumStore';
import { NoticeStore } from './noticeStore';
import type { DataProvider } from './dataProvider';
import { buildGuideLists, type GuideList } from './guideLists';
import { clearLastGuides, loadLastGuide, saveLastGuide } from './lastGuide';
import { locateNote } from './noteAnchors';
import { NotesStore } from './notesStore';
import { summarizePractice, type PracticeProgress } from './practiceProgress';
import {
  addBasePath,
  buildRouteUrl,
  readBrowserRoute,
  syncBrowserUrl,
  type AppRoute
} from './router';

export interface ViewerOptions {
  /**
   * Address the graph lives under, such as `/graphs/sql-basics`. Leave out if it has the whole site. End it with `#` to
   * keep the addresses of guides after a `#`, for hosts that only know the first page.
   */
  basePath?: string;
  /** Page that lists every graph, for an app that has one. */
  libraryUrl?: string;
  /** Set when progress is saved somewhere other than this browser, so it can't be imported or reset here. */
  progressOutsideBrowser?: boolean;
  /** Set to link to Quest from the welcome page. */
  creditQuest?: boolean;
}

/** Everything the viewer shows for one graph. Each app supplies the graph's data, and a backend that saves progress. */
export class ViewerStore implements QstAppState {
  private readonly provider: DataProvider;
  readonly backend: QstBackend;
  readonly options: ViewerOptions;
  private allItems: quiz.QuizItemDTO[] = [];
  private applyingRoute = false;
  /** How far down each guide the reader was, for returning to it. Choosing another guide opens it at the top. */
  readonly readingPositions = new Map<string, number>();
  private initPromise: Promise<void> | null = null;
  private refreshProblem = 0;

  // Loading & Manifest State
  loading: boolean = true;
  loadError: string = '';
  manifest: GraphOverview | null = null;
  graph: graph.GraphDTO | null = null;

  // Global Shell State
  workspaceMode: WorkspaceMode = 'graph';
  /** Whether the graph's introduction covers the workspace. */
  welcomeOpen: boolean = false;
  /** The guide most recently read in this browser, which may no longer exist. */
  private lastGuideId: string = '';
  showCommandPalette: boolean = false;

  // Selected Guide & Navigator State
  selectedGuideId: string = '';
  selectedGuide: graph.GuideDetailDTO | null = null;
  guideBodyLines: string[] = [];
  guideRenderedBlocks: RenderedGuideBlock[] = [];
  learningPath: string[] = [];
  quizItems: quiz.QuizItemDTO[] = [];

  // Segment Anchoring
  selectedRanges: LineRange[] = [];

  // Domain Sub-Stores
  readonly notices = new NoticeStore();
  readonly layout: LayoutStore<ViewerRightTab>;
  readonly practice: PracticeStore;
  readonly quiz: QuizStore;
  readonly curriculum: CurriculumStore;
  /** Missing if the app has no notes. */
  readonly notes?: NotesStore;

  constructor(provider: DataProvider, backend: QstBackend, options: ViewerOptions = {}) {
    this.provider = provider;
    this.backend = backend;
    this.options = options;
    const self = this;

    this.layout = new LayoutStore<ViewerRightTab>({
      get storageNamespace() {
        return self.storageNamespace;
      },
      get selectedGuideId() {
        return self.selectedGuideId;
      },
      rememberGraphPanes: true,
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
      clearSelectedLines: () => {
        self.selectedRanges = [];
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
      // The shared stores only report failures.
      setStatusMessage: (msg) => self.notices.error(msg),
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
      get standaloneQuizzes() {
        return self.quiz.standaloneQuizzes;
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
      // The shared stores only report failures.
      setStatusMessage: (msg) => self.notices.error(msg),
      syncUrl: (replace) => self.syncUrl(replace),
      selectGuide: (id) => self.selectGuide(id),
      selectStandaloneQuiz: (id) => self.quiz.selectStandaloneQuiz(id)
    });

    if (backend.notes) {
      this.notes = new NotesStore(backend.notes, {
        get selectedGuideId() {
          return self.selectedGuideId;
        },
        get guideLines() {
          return self.selectedGuide?.id === self.selectedGuideId ? self.guideBodyLines : null;
        },
        get selectedRanges() {
          return self.selectedRanges;
        },
        get guideIds() {
          return self.guideLists.flatMap((list) => list.sections.flatMap((s) => s.guideIds));
        },
        showTab: () => self.showNotes(),
        reportError: (message) => self.notices.error(message)
      });
    }

    makeAutoObservable<
      ViewerStore,
      | 'provider'
      | 'backend'
      | 'options'
      | 'allItems'
      | 'applyingRoute'
      | 'initPromise'
      | 'refreshProblem'
      | 'notices'
      | 'layout'
      | 'practice'
      | 'quiz'
      | 'curriculum'
      | 'notes'
    >(
      this,
      {
        provider: false,
        backend: false,
        options: false,
        allItems: false,
        applyingRoute: false,
        readingPositions: false,
        initPromise: false,
        refreshProblem: false,
        notices: false,
        layout: false,
        practice: false,
        quiz: false,
        curriculum: false,
        notes: false
      },
      { autoBind: true }
    );

    reaction(
      () => this.pageTitle,
      (title) => {
        if (title && typeof document !== 'undefined') document.title = title;
      }
    );

    reaction(
      () => this.guideOnScreen,
      () => {
        // Leaving the welcome page can pass through the guide behind it on the way to another.
        queueMicrotask(() => this.rememberGuideOnScreen());
      }
    );
  }

  /** Name to save this graph's view under. Titles can repeat in a library, but addresses can't. */
  get storageNamespace(): string {
    return this.options.basePath || this.graph?.title || 'qst-web';
  }

  /** The browser's title for the page, with what is open first, so that tabs and history can be told apart. */
  get pageTitle(): string {
    const graphTitle = this.graph?.title ?? '';
    return [this.openPageName, graphTitle].filter(Boolean).join(' · ');
  }

  /** What is open inside the graph. Empty on the welcome page. */
  private get openPageName(): string {
    if (this.welcomeOpen) return '';
    if (this.workspaceMode === 'quizzes') {
      const { standaloneQuizzes, selectedQuizId } = this.quiz;
      return standaloneQuizzes.find((q) => q.id === selectedQuizId)?.title || 'Quizzes';
    }
    if (this.workspaceMode === 'curriculums') {
      const { curriculums, selectedCurriculumId } = this.curriculum;
      const title = curriculums.find((c) => c.id === selectedCurriculumId)?.title;
      // A curriculum often shares the graph's title
      return title && title !== this.graph?.title ? title : 'Curriculums';
    }
    return this.layout.graphCenterView === 'map' ? 'Map' : this.selectedGuideId;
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
        this.notes?.load(),
        this.loadBundle()
      ]);
    })();
    return this.initPromise;
  }

  async loadBundle(forceReload = false) {
    runInAction(() => {
      this.loading = true;
      this.loadError = '';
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
        this.lastGuideId = loadLastGuide(this.storageNamespace);
        this.quiz.setStandaloneQuizzes(manifest.standalone_quizzes || []);
        this.curriculum.setSummaries(manifest.curriculums || []);
        this.practice.onGraphLoaded(manifest.graph);
      });

      const initialRoute = typeof window !== 'undefined' ? this.readRoute() : null;

      await this.applyRoute(initialRoute ?? { mode: 'welcome' }, true);
    } catch (err: any) {
      runInAction(() => {
        this.loadError = err?.message || String(err);
      });
    } finally {
      runInAction(() => {
        this.loading = false;
      });
    }
  }

  /**
   * Loads the graph again after its files change, keeping the reader's place and any questions in progress. Shows
   * nothing new if a file has a mistake, since it may be half-edited.
   */
  async refresh() {
    if (!this.graph) {
      await this.loadBundle(true);
      return;
    }
    this.provider.clearCache();
    try {
      const [manifest, items] = await Promise.all([
        this.provider.loadManifest(),
        this.provider.loadAllItems()
      ]);
      const guides = manifest.graph.guides || [];
      const quizList = manifest.standalone_quizzes || [];
      const curriculumList = manifest.curriculums || [];
      const has = (list: { id: string }[], id: string) => list.some((entry) => entry.id === id);

      const { selectedGuideId } = this;
      const { selectedQuizId } = this.quiz;
      const { selectedCurriculumId } = this.curriculum;
      const [guide, quizDetail, curriculumDetail] = await Promise.all([
        has(guides, selectedGuideId) ? this.provider.loadGuide(selectedGuideId) : null,
        has(quizList, selectedQuizId) ? this.backend.loadStandaloneQuiz(selectedQuizId) : null,
        has(curriculumList, selectedCurriculumId)
          ? this.backend.loadCurriculum(selectedCurriculumId)
          : null,
        // Renaming a question or quiz renames its saved answers too.
        this.practice.loadHistory(),
        this.quiz.loadHistory(),
        this.curriculum.loadHistory(),
        this.notes?.load()
      ]);

      const guideWasOpen = this.guideOnScreen;
      runInAction(() => {
        this.notices.dismiss(this.refreshProblem);
        this.allItems = items;
        if (!comparer.structural(this.manifest, manifest)) {
          this.manifest = manifest;
          this.graph = manifest.graph;
          this.practice.onGraphRefreshed(manifest.graph);
        }
        this.quiz.onQuizzesRefreshed(quizList, quizDetail);
        this.curriculum.onCurriculumsRefreshed(curriculumList, curriculumDetail);

        // The reader may have opened another guide in the meantime, which is already up to date.
        if (guide && guide.id === this.selectedGuideId) {
          if (!comparer.structural(this.selectedGuide, guide)) {
            this.showGuide(guide);
            this.selectedRanges = normalizeRanges(this.selectedRanges, this.guideBodyLines.length);
          }
          this.showGuideLinks(guide.id);
        }
        if (this.practice.practiceSession.stage !== 'running') {
          this.practice.refreshPracticePool();
        }
      });

      await this.replaceMissingSelection();
      if (guideWasOpen && !has(guides, guideWasOpen)) {
        this.notices.info(`"${guideWasOpen}" was renamed or deleted.`, { sticky: true });
      }
    } catch (err: any) {
      this.refreshProblem = this.notices.error(
        `Can't show the latest changes: ${err?.message || err}`
      );
    }
  }

  /** Opens something else if what was open has been deleted. */
  private async replaceMissingSelection() {
    const guides = this.graph?.guides || [];
    if (guides.length === 0) {
      runInAction(() => this.closeGuide());
    } else if (!guides.some((g) => g.id === this.selectedGuideId)) {
      await this.selectGuide(this.resumeGuideId || this.startGuideId, {
        preservePractice: this.practice.practiceSession.stage === 'running',
        skipUrlSync: true
      });
    }
    const [firstQuiz] = this.quiz.standaloneQuizzes;
    if (this.workspaceMode === 'quizzes' && !this.quiz.selectedQuizId && firstQuiz) {
      await this.quiz.selectStandaloneQuiz(firstQuiz.id, { skipUrlSync: true });
    }
    if (this.workspaceMode === 'curriculums' && !this.curriculum.selectedCurriculumId) {
      const [firstCurriculum] = this.curriculum.curriculums;
      if (firstCurriculum) {
        await this.curriculum.selectCurriculum(firstCurriculum.id, { skipUrlSync: true });
      } else {
        runInAction(() => {
          this.workspaceMode = 'graph';
        });
      }
    }
    this.syncUrl(true);
  }

  // --- URL Routing ---

  async handlePopState() {
    if (!this.graph || typeof window === 'undefined') return;
    const route = this.readRoute();
    if (route) await this.applyRoute(route, false);
    else this.syncUrl(true); // so reloading the page returns to the same guide
  }

  private readRoute(): AppRoute | null {
    return readBrowserRoute(this.options.basePath ?? '');
  }

  private async applyRoute(route: AppRoute, replaceUrl: boolean) {
    if (!this.graph) return;
    this.applyingRoute = true;
    this.welcomeOpen = route.mode === 'welcome';
    const missing = this.missingFrom(route);
    try {
      if (route.mode === 'welcome') {
        this.workspaceMode = 'graph';
        this.selectedRanges = [];
        await this.ensureGuideSelected();
        return;
      }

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
          await this.ensureGuideSelected();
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
        await this.ensureGuideSelected();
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
            : this.startGuideId;
        await this.selectGuide(targetGuide, { skipUrlSync: true });

        const lines = graphRoute.lines;
        if (lines && lines.length > 0 && !missing) {
          runInAction(() => {
            this.selectedRanges = normalizeRanges(lines, this.guideBodyLines.length);
          });
        }
      } else {
        runInAction(() => this.closeGuide());
      }

      if (replaceUrl) {
        this.syncUrl(true);
      }
    } finally {
      this.applyingRoute = false;
      if (missing) {
        this.notices.info(`${missing} isn't in this graph. It may have been renamed or deleted.`, {
          sticky: true
        });
        this.syncUrl(true);
      }
    }
  }

  /** What an address asks for that the graph doesn't have, as the start of a sentence. Empty if nothing. */
  private missingFrom(route: AppRoute): string {
    const lacks = (list: { id: string }[], id?: string) =>
      Boolean(id) && !list.some((entry) => entry.id === id);
    if (route.mode === 'graph' && lacks(this.graph?.guides || [], route.guideId)) {
      return `The guide "${route.guideId}"`;
    }
    if (route.mode === 'quizzes' && lacks(this.quiz.standaloneQuizzes, route.quizId)) {
      return `The quiz "${route.quizId}"`;
    }
    if (
      route.mode === 'curriculums' &&
      lacks(this.curriculum.curriculums, route.curriculumId)
    ) {
      return `The curriculum "${route.curriculumId}"`;
    }
    return '';
  }

  /** Readies a guide behind other pages, so the graph workspace has one to show. */
  private async ensureGuideSelected() {
    if (!this.selectedGuideId) {
      await this.selectGuide(this.resumeGuideId || this.startGuideId, { skipUrlSync: true });
    }
  }

  /** What the viewer shows, as an address inside the graph. */
  get currentRoute(): AppRoute {
    if (this.welcomeOpen) return { mode: 'welcome' };
    if (this.workspaceMode === 'curriculums') {
      return {
        mode: 'curriculums',
        curriculumId: this.curriculum.selectedCurriculumId || undefined,
        unitId: this.curriculum.selectedUnitId || undefined
      };
    }
    if (this.workspaceMode === 'quizzes') {
      return { mode: 'quizzes', quizId: this.quiz.selectedQuizId || undefined };
    }
    return {
      mode: 'graph',
      guideId: this.selectedGuideId || undefined,
      lines: this.selectedRanges.length > 0 ? this.selectedRanges : undefined,
      view: this.layout.graphCenterView === 'map' ? 'map' : undefined
    };
  }

  private syncUrl(replace = false) {
    if (this.applyingRoute) return;
    syncBrowserUrl(this.currentRoute, replace, this.options.basePath);
  }

  getShareableUrl(): string {
    const path = addBasePath(buildRouteUrl(this.currentRoute), this.options.basePath ?? '');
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
        this.notices.info('Copied link to clipboard');
        return true;
      }
    } catch {
      // fall through
    }
    this.notices.info(`Link: ${url}`, { sticky: true });
    return false;
  }

  // --- Workspace Mode ---

  showWelcome() {
    if (this.welcomeOpen) return;
    this.welcomeOpen = true;
    this.workspaceMode = 'graph';
    this.selectedRanges = [];
    this.layout.closeMobileDrawers();
    this.syncUrl(false);
  }

  openGuide(id: string) {
    void this.selectGuide(id);
    this.openGraphView('reader');
  }

  showNotes() {
    this.setWorkspaceMode('graph');
    this.layout.setActiveRightTab('notes');
    this.layout.setRightPaneOpen(true);
  }

  /** Opens a note's guide with its passages highlighted, wherever they are now. */
  async openNote(note: journal.NoteDTO) {
    const { guide_id: id } = note;
    if (!this.graph?.guides.some((guide) => guide.id === id)) return;
    this.openGraphView('reader');
    if (this.selectedGuide?.id === id && this.selectedGuideId === id) {
      // The page scrolls to a new highlight, so clear the old one in case it's the same.
      this.selectedRanges = [];
      await new Promise((resolve) => setTimeout(resolve));
    } else {
      await this.selectGuide(id);
    }
    // The reader may have moved on in the meantime.
    if (this.selectedGuideId !== id || this.selectedGuide?.id !== id) return;
    runInAction(() => {
      this.selectedRanges = locateNote(this.guideBodyLines, note).ranges;
      this.layout.closeMobileDrawers();
      this.syncUrl(true);
    });
  }

  openGraphView(view: GraphCenterView) {
    this.setWorkspaceMode('graph');
    this.layout.setGraphCenterView(view);
  }

  setWorkspaceMode(mode: WorkspaceMode) {
    if (this.welcomeOpen) {
      this.welcomeOpen = false;
      if (mode === 'graph') {
        // Callers often pick a guide or view next. Waiting for that keeps the guide behind the
        // welcome page out of the browser's history.
        queueMicrotask(() => this.syncUrl(false));
        return;
      }
    }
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

  /** Modes this graph has content for, in display order. */
  get availableModes(): { mode: WorkspaceMode; label: string; count?: number }[] {
    const quizCount = this.quiz.standaloneQuizzes.length;
    const curriculumCount = this.curriculum.curriculums.length;
    return [
      { mode: 'graph', label: 'Graph' },
      ...(quizCount > 0
        ? [{ mode: 'quizzes' as const, label: 'Quizzes', count: quizCount }]
        : []),
      ...(curriculumCount > 0
        ? [{ mode: 'curriculums' as const, label: 'Curriculums', count: curriculumCount }]
        : [])
    ];
  }

  get guideLists(): GuideList[] {
    return this.graph ? buildGuideLists(this.graph) : [];
  }

  /** Where a newcomer should begin: the first guide listed. */
  get startGuideId(): string {
    return this.guideLists[0]?.sections[0].guideIds[0] ?? '';
  }

  get practiceProgress(): PracticeProgress {
    return summarizePractice(this.graph ? this.allItems : [], this.practice.practiceHistory);
  }

  /** Progress in each guide that has been practiced. */
  get practiceProgressByGuide(): Map<string, PracticeProgress> {
    const progress = new Map<string, PracticeProgress>();
    for (const { id } of this.graph?.guides ?? []) {
      const items = this.allItems.filter((item) => item.guide_id === id);
      const summary = summarizePractice(items, this.practice.practiceHistory);
      if (summary.attempted > 0) progress.set(id, summary);
    }
    return progress;
  }

  /** The guide to continue from, or empty when there is none. */
  get resumeGuideId(): string {
    const known = this.graph?.guides.some((guide) => guide.id === this.lastGuideId);
    return known ? this.lastGuideId : '';
  }

  /** The guide being read. Guides loaded behind other pages or picked on the map don't count. */
  private get guideOnScreen(): string {
    const reading =
      !this.welcomeOpen &&
      this.workspaceMode === 'graph' &&
      this.layout.graphCenterView === 'reader' &&
      this.selectedGuide?.id === this.selectedGuideId;
    return reading ? this.selectedGuideId : '';
  }

  private rememberGuideOnScreen() {
    const id = this.guideOnScreen;
    if (!this.graph || !id || id === this.lastGuideId) return;
    this.lastGuideId = id;
    saveLastGuide(this.storageNamespace, id);
  }

  get questionCount(): number {
    return Object.values(this.manifest?.item_counts_by_guide ?? {}).reduce((a, b) => a + b, 0);
  }

  /** Whether the current mode's list is open. */
  get sidebarOpen(): boolean {
    if (this.workspaceMode === 'curriculums') return this.layout.curriculumSidebarOpen;
    if (this.workspaceMode === 'quizzes') return this.layout.quizSidebarOpen;
    return this.layout.leftPaneOpen;
  }

  toggleSidebar() {
    if (this.welcomeOpen) return;
    if (this.workspaceMode === 'curriculums') {
      this.layout.toggleCurriculumSidebar();
    } else if (this.workspaceMode === 'quizzes') {
      this.layout.toggleQuizSidebar();
    } else {
      this.layout.toggleLeftPane();
    }
  }

  // --- Progress Export / Import / Reset ---

  async exportProgressFile() {
    await this.notes?.load(); // another tab may have changed them
    const jsonText = serializeProgressBackup(
      this.graph?.title || 'quest-graph',
      this.practice.practiceHistory,
      this.quiz.quizHistory,
      this.curriculum.curriculumChecks,
      this.notes?.notes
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
    if (this.notes?.loadError) {
      this.notices.error(`Exported study progress, but maybe not all notes: ${this.notes.loadError}`);
    } else {
      this.notices.info(`Exported study progress${this.notes ? ' and notes' : ''} JSON`);
    }
  }

  async importProgressText(rawText: string): Promise<{ ok: boolean; message: string }> {
    try {
      const parsed = parseProgressBackup(rawText);
      // Notes go first, because they're the part that can fail.
      const noteCount = (await this.notes?.importNotes(parsed.notes)) ?? 0;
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
      const msg = `Imported progress (${parsed.practiceCount} practice, ${parsed.quizCount} quiz, ${parsed.curriculumCheckCount} curriculum checks, ${noteCount} new or updated notes)${
        parsed.damagedNoteCount > 0 ? `. Damaged notes left out: ${parsed.damagedNoteCount}` : ''
      }`;
      this.notices.info(msg);
      return { ok: true, message: msg };
    } catch (err: any) {
      const msg = `Import failed: ${err?.message || err}`;
      this.notices.error(msg);
      return { ok: false, message: msg };
    }
  }

  resetAllProgress() {
    clearAllProgress();
    clearLastGuides();
    this.lastGuideId = '';
    this.practice.resetHistory();
    this.quiz.resetHistory();
    this.curriculum.resetChecks();
    this.notices.info(
      this.notes?.count
        ? 'Cleared local study progress. Your notes are still here.'
        : 'Cleared local study progress'
    );
  }

  // --- Guide Selection & Segment Anchoring ---

  applySegmentRange(segmentStr: string, syncUrlFlag = false) {
    this.selectedRanges = segmentToRanges(toFileBody(this.selectedGuide?.body), segmentStr);
    if (syncUrlFlag) {
      this.syncUrl(true);
    }
  }

  clearLineAnchor() {
    this.selectedRanges = [];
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
    if (!this.applyingRoute && id !== this.selectedGuideId) this.readingPositions.delete(id);
    runInAction(() => {
      this.selectedGuideId = id;
      if (!preserveAnchor) {
        this.selectedRanges = [];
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
        this.showGuide(guideDetail);
        this.showGuideLinks(id);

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
      this.notices.error(`Failed to load guide: ${err?.message || err}`);
    }
  }

  private showGuide(detail: graph.GuideDetailDTO) {
    this.selectedGuide = detail;
    this.guideBodyLines = detail?.body ? detail.body.split('\n') : [];
    this.guideRenderedBlocks = parseMarkdownBlocksWithLines(detail?.body || '');
  }

  /** Finds what the rest of the graph has for a guide. */
  private showGuideLinks(id: string) {
    this.quizItems = this.allItems.filter((it) => it.guide_id === id);
    this.learningPath = this.graph ? computeLearningPath(id, this.graph.guides) : [];
  }

  private closeGuide() {
    this.selectedGuideId = '';
    this.selectedGuide = null;
    this.guideBodyLines = [];
    this.guideRenderedBlocks = [];
    this.learningPath = [];
    this.quizItems = [];
    this.practice.practicePool = [];
  }

  doesBlockOverlapSelection(blk: RenderedGuideBlock): boolean {
    return rangesOverlap(this.selectedRanges, blk.startLine, blk.endLine);
  }

  handleBlockAnchorClick(blk: RenderedGuideBlock, e: { shiftKey: boolean }) {
    const clicked = { start: blk.startLine, end: blk.endLine };
    this.selectedRanges = e.shiftKey ? extendRanges(this.selectedRanges, clicked) : [clicked];
    this.syncUrl(true);
  }

  getActiveSegment(): string {
    if (this.selectedRanges.length > 0) {
      return formatRanges(this.selectedRanges);
    }
    const maxLine = Math.max(1, this.guideBodyLines.length);
    return `1-${maxLine}`;
  }

  // --- Global Study Keyboard Navigation ---

  handleStudyKeydown(e: KeyboardEvent): boolean {
    if (this.showCommandPalette || !this.graph || this.welcomeOpen) return false;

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
