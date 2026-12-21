import { configure, makeAutoObservable, runInAction } from 'mobx';
import {
  parseMarkdownBlocksWithLines,
  type RenderedGuideBlock
} from './markdown';
import { WindowSetDarkTheme, WindowSetLightTheme } from '../wailsjs/runtime/runtime.js';
import {
  LoadGraph,
  GetGuide,
  GetLearningPath,
  GetQuizItems,
  SelectGraphDirectory,
  SelectParentDirectory,
  CreateGraphWorkspace,
  ValidateGraph,
  GetGraphStats,
  UpdateManifest,
  ListGuideFolders,
  CreateGuide,
  SaveGuide,
  MoveGuide,
  PreviewRenameGuide,
  RenameGuide,
  PreviewDeleteGuide,
  DeleteGuide,
  GetRecentGraphs,
  SetHasUnsavedChanges,
  ConfirmClose
} from '../wailsjs/go/main/App.js';
import { graph, quiz, workspace } from '../wailsjs/go/models';
import {
  type RightTab,
  type CurriculumInspectorTab,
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
  type EditableChoice,
  type EditableNumericSpec,
  type EditableMathSpec,
  type EditableSpellingSpec,
  type EditableBlank,
  type EditablePair,
  type BuilderNotice
} from './stores/types';
import { BuilderStore } from './stores/builderStore';
import { CurriculumStore } from './stores/curriculumStore';
import { PracticeStore } from './stores/practiceStore';
import { QuizStore } from './stores/quizStore';
import { PREF_KEYS, readStorage, writeStorage } from './stores/storage';
import { formatRenameImpactDetail, type ManifestDraft } from './stores/graphHelpers';
import {
  createGuideDraftSnapshot,
  formatGuideSaveIssuesToast,
  isGuideDraftDirty as computeGuideDraftDirty,
  normalizeLineEndings,
  serializeStructuredToRaw,
  type EditableSubGuide,
  type GuideDraftSnapshot
} from './stores/guideEditorHelpers';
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

configure({ enforceActions: 'never' });

export type {
  RightTab,
  CurriculumInspectorTab,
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
  EditableChoice,
  EditableNumericSpec,
  EditableMathSpec,
  EditableSpellingSpec,
  EditableBlank,
  EditablePair,
  BuilderNotice
};
export type { ResizablePanelId };

export interface WorkspaceChangeFlags {
  graph?: boolean;
  items?: boolean;
  quizzes?: boolean;
  curriculums?: boolean;
}

export interface GuideDraftState extends GuideDraftSnapshot {
  guideId: string;
  editing: boolean;
  splitPreview: boolean;
  loadedModifiedAt: number;
  baselineGuide: graph.GuideDetailDTO;
  externalConflict: boolean;
  externalDiskGuide: graph.GuideDetailDTO | null;
  saving: boolean;
  blockingIssues: graph.ValidationIssueDTO[];
  errorMessage: string;
}

export interface PendingUnsavedGuard {
  actionLabel: string;
  confirmLabel?: string;
  onContinue: () => Promise<void> | void;
}

export interface GuideLifecycleModalState {
  type: 'rename' | 'move' | 'delete';
  guideId: string;
}

export interface ToastItem {
  id: number;
  message: string;
  detail?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

class StudioState {
  private refreshInFlight = false;
  private pendingRefresh: WorkspaceChangeFlags | null = null;
  private initPromise: Promise<void> | null = null;
  private nextToastId = 1;
  private toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

  // Workspace State
  graphDir: string = '';
  graph: graph.GraphDTO | null = null;
  recentGraphs: string[] = [];
  viewportWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1440;
  isCompactViewport: boolean = false;
  panelWidths: Record<ResizablePanelId, number> = createDefaultPanelWidths();
  workspaceMode: WorkspaceMode = 'graph';
  graphCenterView: GraphCenterView = 'reader';
  theme: ThemeMode = 'dark';
  metroMapGraphKey: string = '';
  metroMapLocalMode: boolean = true;
  metroMapEnabledScopes: string[] | null = null;
  metroMapExpandedStationIds: string[] = [];
  metroMapExpandAll: boolean = false;
  metroMapTransform: { x: number; y: number; scale: number } | null = null;
  metroMapLastSelectedGuideId: string | null = null;
  leftPaneOpen: boolean = true;
  guideSidebarViewMode: 'flat' | 'tree' = 'tree';
  guideSidebarCollapsedByWorkspace: Record<string, string[]> = {};
  rightPaneOpen: boolean = true;
  quizSidebarOpen: boolean = true;
  curriculumSidebarOpen: boolean = true;
  curriculumInspectorOpen: boolean = true;
  activeRightTab: RightTab = 'inspector';
  activeCurriculumTab: CurriculumInspectorTab = 'overview';
  statusMessage: string = 'Ready';
  toasts: ToastItem[] = [];
  showCommandPalette: boolean = false;
  showNewGraphModal: boolean = false;
  showSettingsModal: boolean = false;
  settingsInitialTab: 'manifest' | 'tours' = 'manifest';
  showHealthDrawer: boolean = false;
  healthInitialTab: 'issues' | 'stats' = 'issues';
  showNewGuideModal: boolean = false;
  newGuideDefaultFolder: string = '';
  lifecycleModal: GuideLifecycleModalState | null = null;

  // Graph Validation & Stats State
  validationResult: graph.ValidationResultDTO | null = null;
  graphStats: graph.GraphStatsDTO | null = null;
  guideFolders: string[] = [];

  // Guide Authoring Draft & Unsaved Guard State
  guideDraft: GuideDraftState | null = null;
  pendingUnsavedGuard: PendingUnsavedGuard | null = null;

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

  // Composed Domain Sub-Stores
  readonly builder: BuilderStore;
  readonly curriculum: CurriculumStore;
  readonly quiz: QuizStore;
  readonly practice: PracticeStore;

  // Zoom & UI Scaling State
  zoomLevel: number = 100;

  constructor() {
    const self = this;

    this.builder = new BuilderStore({
      get graphDir() {
        return self.graphDir;
      },
      get selectedGuide() {
        return self.selectedGuide;
      },
      getActiveSegment: () => this.getActiveSegment(),
      applySegmentRange: (seg) => this.applySegmentRange(seg),
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      openBuilderTab: () => {
        this.activeRightTab = 'questions';
        this.rightPaneOpen = true;
        if (this.isCompactViewport) {
          this.leftPaneOpen = false;
        }
      },
      onQuizItemsMutated: async (guideId) => {
        this.quizItems = await GetQuizItems(this.graphDir, guideId);
        if (this.practice.practiceSession.stage !== 'running') {
          await this.practice.refreshPracticePool();
        }
      }
    });

    this.curriculum = new CurriculumStore({
      get graphDir() {
        return self.graphDir;
      },
      get isCompactViewport() {
        return self.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      get activeCurriculumTab() {
        return self.activeCurriculumTab;
      },
      set activeCurriculumTab(tab) {
        self.activeCurriculumTab = tab;
      },
      get curriculumSidebarOpen() {
        return self.curriculumSidebarOpen;
      },
      set curriculumSidebarOpen(open) {
        self.curriculumSidebarOpen = open;
      },
      get curriculumInspectorOpen() {
        return self.curriculumInspectorOpen;
      },
      set curriculumInspectorOpen(open) {
        self.curriculumInspectorOpen = open;
      },
      setWorkspaceMode: (mode) => this.setWorkspaceMode(mode),
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      selectGuide: (id) => this.selectGuide(id),
      selectStandaloneQuiz: (quizID) => this.quiz.selectStandaloneQuiz(quizID)
    });

    this.quiz = new QuizStore({
      get graphDir() {
        return self.graphDir;
      },
      get isCompactViewport() {
        return self.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      get quizSidebarOpen() {
        return self.quizSidebarOpen;
      },
      set quizSidebarOpen(open) {
        self.quizSidebarOpen = open;
      },
      setWorkspaceMode: (mode) => this.setWorkspaceMode(mode),
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      selectGuide: (id) => this.selectGuide(id),
      onQuizAttemptRecorded: () => {
        if (this.curriculum.curriculums.length > 0) {
          void this.curriculum.refreshInPlace();
        }
      }
    });

    this.practice = new PracticeStore({
      get graphDir() {
        return self.graphDir;
      },
      get graph() {
        return self.graph;
      },
      get selectedGuideId() {
        return self.selectedGuideId;
      },
      get quizItems() {
        return self.quizItems;
      },
      get isCompactViewport() {
        return self.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      set workspaceMode(mode) {
        self.workspaceMode = mode;
      },
      get activeRightTab() {
        return self.activeRightTab;
      },
      set activeRightTab(tab) {
        self.activeRightTab = tab;
      },
      get rightPaneOpen() {
        return self.rightPaneOpen;
      },
      set rightPaneOpen(open) {
        self.rightPaneOpen = open;
      },
      get leftPaneOpen() {
        return self.leftPaneOpen;
      },
      set leftPaneOpen(open) {
        self.leftPaneOpen = open;
      },
      get startLine() {
        return self.startLine;
      },
      set startLine(line) {
        self.startLine = line;
      },
      get endLine() {
        return self.endLine;
      },
      set endLine(line) {
        self.endLine = line;
      },
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      applySegmentRange: (seg) => this.applySegmentRange(seg),
      selectGuide: (id, options) => this.selectGuide(id, options)
    });

    makeAutoObservable<
      StudioState,
      | 'refreshInFlight'
      | 'pendingRefresh'
      | 'initPromise'
      | 'nextToastId'
      | 'toastTimers'
      | 'builder'
      | 'curriculum'
      | 'quiz'
      | 'practice'
    >(
      this,
      {
        refreshInFlight: false,
        pendingRefresh: false,
        initPromise: false,
        nextToastId: false,
        toastTimers: false,
        builder: false,
        curriculum: false,
        quiz: false,
        practice: false
      },
      { autoBind: true }
    );
  }

  // --- Viewport & Drawer Management ---

  setViewportWidth(width: number) {
    this.viewportWidth = width;
    const nextCompact = width < 1024;
    if (nextCompact !== this.isCompactViewport) {
      this.isCompactViewport = nextCompact;
      if (nextCompact) {
        this.leftPaneOpen = false;
        this.rightPaneOpen = false;
        this.quizSidebarOpen = false;
        this.curriculumSidebarOpen = false;
        this.curriculumInspectorOpen = false;
      } else {
        this.leftPaneOpen = true;
        this.rightPaneOpen = true;
        if (this.quiz.quizSession.stage !== 'running') {
          this.quizSidebarOpen = true;
        }
        this.curriculumSidebarOpen = true;
        this.curriculumInspectorOpen = true;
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
    if (this.quiz.quizSession.stage === 'running') return;
    this.quizSidebarOpen = !this.quizSidebarOpen;
  }

  toggleCurriculumSidebar() {
    const next = !this.curriculumSidebarOpen;
    this.curriculumSidebarOpen = next;
    if (next && this.isCompactViewport) {
      this.curriculumInspectorOpen = false;
    }
  }

  toggleCurriculumInspector() {
    const next = !this.curriculumInspectorOpen;
    this.curriculumInspectorOpen = next;
    if (next && this.isCompactViewport) {
      this.curriculumSidebarOpen = false;
    }
  }

  closeMobileDrawers() {
    if (this.isCompactViewport) {
      this.leftPaneOpen = false;
      this.rightPaneOpen = false;
      this.quizSidebarOpen = false;
      this.curriculumSidebarOpen = false;
      this.curriculumInspectorOpen = false;
    }
  }

  // --- Resizable Side Panels ---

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

  get curriculumPanelWidths(): { leftWidth: number; rightWidth: number } {
    return resolveWorkspacePanelWidths({
      availableWidth: this.effectiveViewportWidth,
      leftPanel: {
        id: 'curriculumLeft',
        open: this.curriculumSidebarOpen,
        width: this.panelWidths.curriculumLeft
      },
      rightPanel: {
        id: 'curriculumRight',
        open: this.curriculumInspectorOpen,
        width: this.panelWidths.curriculumRight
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

  setPanelWidth(
    panelId: ResizablePanelId,
    proposedWidth: number,
    options?: { availableWidth?: number; oppositeOpenWidth?: number }
  ) {
    const availableWidth = options?.availableWidth ?? this.effectiveViewportWidth;
    const oppositeOpenWidth = options?.oppositeOpenWidth ?? 0;
    const next = clampDragPanelWidth({
      panelId,
      proposedWidth,
      availableWidth,
      oppositeOpenWidth
    });
    this.panelWidths[panelId] = next;
    writeStorage(PANEL_WIDTH_CONFIGS[panelId].storageKey, String(next));
  }

  resetPanelWidth(panelId: ResizablePanelId) {
    const defaultWidth = PANEL_WIDTH_CONFIGS[panelId].defaultWidth;
    this.panelWidths[panelId] = defaultWidth;
    writeStorage(PANEL_WIDTH_CONFIGS[panelId].storageKey, String(defaultWidth));
  }

  get guideSidebarCollapsedFolders(): Set<string> {
    const key = this.graphDir || '';
    return new Set(this.guideSidebarCollapsedByWorkspace[key] || []);
  }

  setGuideSidebarViewMode(mode: 'flat' | 'tree') {
    this.guideSidebarViewMode = mode;
  }

  toggleGuideSidebarFolder(path: string) {
    const key = this.graphDir || '';
    const next = new Set(this.guideSidebarCollapsedByWorkspace[key] || []);
    if (next.has(path)) {
      next.delete(path);
    } else {
      next.add(path);
    }
    this.guideSidebarCollapsedByWorkspace[key] = Array.from(next);
  }

  setGuideSidebarCollapsedFolders(paths: Iterable<string>) {
    const key = this.graphDir || '';
    this.guideSidebarCollapsedByWorkspace[key] = Array.from(new Set(paths));
  }

  expandGuideSidebarFolder(path: string, includeAncestors = false) {
    if (!path) return;
    const key = this.graphDir || '';
    const current = this.guideSidebarCollapsedByWorkspace[key];
    if (!current || current.length === 0) return;
    const next = new Set(current);
    let changed = false;
    if (includeAncestors) {
      const parts = path.split('/');
      let acc = '';
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        if (next.delete(acc)) {
          changed = true;
        }
      }
    } else if (next.delete(path)) {
      changed = true;
    }
    if (changed) {
      this.guideSidebarCollapsedByWorkspace[key] = Array.from(next);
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
            this.curriculumSidebarOpen = false;
            this.curriculumInspectorOpen = false;
          }
        }
        this.initTheme();
        this.initZoom();
        this.initPreferences();
      });
      await this.loadRecents();
      if (this.recentGraphs.length > 0) {
        await this.handleLoadGraph(this.recentGraphs[0]);
      }
    })();
    return this.initPromise;
  }

  initPreferences() {
    this.practice.loadPrefs();
    this.quiz.loadPrefs();
    for (const panelId of RESIZABLE_PANEL_IDS) {
      const cfg = PANEL_WIDTH_CONFIGS[panelId];
      this.panelWidths[panelId] = parseStoredPanelWidth(panelId, readStorage(cfg.storageKey));
    }
  }

  initTheme() {
    const saved = readStorage(PREF_KEYS.theme);
    this.theme = saved === 'light' ? 'light' : 'dark';
    this.applyTheme();
  }

  setTheme(mode: ThemeMode) {
    this.theme = mode;
    this.applyTheme();
    writeStorage(PREF_KEYS.theme, mode);
  }

  toggleTheme() {
    this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
  }

  applyTheme() {
    if (typeof document !== 'undefined' && document.documentElement) {
      if (this.theme === 'light') {
        document.documentElement.dataset.theme = 'light';
      } else {
        delete document.documentElement.dataset.theme;
      }
      document.documentElement.style.colorScheme = this.theme;
    }
    if (typeof window !== 'undefined' && (window as any).runtime) {
      if (this.theme === 'light') {
        WindowSetLightTheme();
      } else {
        WindowSetDarkTheme();
      }
    }
  }

  initZoom() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = window.localStorage.getItem('qst_studio_ui_zoom');
        if (saved) {
          const parsed = parseInt(saved, 10);
          if (!isNaN(parsed) && parsed >= 70 && parsed <= 200) {
            this.zoomLevel = parsed;
          }
        }
      }
    } catch (e) {
      console.warn('Failed to load zoom from localStorage', e);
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
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('qst_studio_ui_zoom', this.zoomLevel.toString());
      }
    } catch (e) {
      console.warn('Failed to save zoom to localStorage', e);
    }
  }

  async loadRecents() {
    try {
      this.recentGraphs = await GetRecentGraphs();
    } catch {
      this.recentGraphs = [];
    }
  }

  openNewGraphModal() {
    this.runWithUnsavedGuard('create a new knowledge graph', () => {
      this.showSettingsModal = false;
      this.showHealthDrawer = false;
      this.showNewGraphModal = true;
    });
  }

  closeNewGraphModal() {
    this.showNewGraphModal = false;
  }

  openSettingsModal(tab: 'manifest' | 'tours' = 'manifest') {
    if (!this.graph) return;
    this.showNewGraphModal = false;
    this.showHealthDrawer = false;
    this.settingsInitialTab = tab;
    this.showSettingsModal = true;
  }

  closeSettingsModal() {
    this.showSettingsModal = false;
  }

  openHealthDrawer(tab: 'issues' | 'stats' = 'issues') {
    if (!this.graph) return;
    this.healthInitialTab = tab;
    this.showHealthDrawer = true;
    void this.refreshGraphHealth();
  }

  closeHealthDrawer() {
    this.showHealthDrawer = false;
  }

  async refreshGraphHealth() {
    if (!this.graphDir) {
      this.validationResult = null;
      this.graphStats = null;
      return;
    }
    try {
      const [val, stats, folders] = await Promise.all([
        ValidateGraph(this.graphDir),
        GetGraphStats(this.graphDir),
        ListGuideFolders(this.graphDir)
      ]);
      runInAction(() => {
        this.validationResult = val;
        this.graphStats = stats;
        this.guideFolders = folders || [];
      });
    } catch (err) {
      console.warn('Failed to refresh graph health:', err);
    }
  }

  async selectParentDirectory(): Promise<string> {
    try {
      return (await SelectParentDirectory()) || '';
    } catch (err: any) {
      this.statusMessage = `Folder dialog error: ${err}`;
      return '';
    }
  }

  async createGraphWorkspace(
    parentDir: string,
    folderName: string,
    input: ManifestDraft
  ): Promise<graph.GraphMutationResultDTO> {
    const payload = graph.ManifestInputDTO.createFrom(input);
    const res = await CreateGraphWorkspace(parentDir, folderName, payload);
    if (res.saved && res.dir_path) {
      this.showNewGraphModal = false;
      await this.handleLoadGraph(res.dir_path);
      this.statusMessage = `Created workspace "${res.graph?.title || input.title}"`;
    }
    return res;
  }

  async updateManifest(input: ManifestDraft): Promise<graph.GraphMutationResultDTO> {
    if (!this.graphDir) {
      throw new Error('No workspace loaded');
    }
    const payload = graph.ManifestInputDTO.createFrom(input);
    const res = await UpdateManifest(this.graphDir, payload);
    if (res.saved && res.graph) {
      runInAction(() => {
        this.graph = res.graph!;
        this.validationResult = res.validation;
        if (res.stats) {
          this.graphStats = res.stats;
        }
        const validScopes = new Set(res.graph!.scopes || []);
        this.practice.pruneFilterScopes(validScopes);
        const tours = res.graph!.tours || [];
        if (this.practice.practiceScope === 'tour' && tours.length === 0) {
          this.practice.practiceScope = 'guide';
          this.practice.practiceTourName = '';
        } else if (
          tours.length > 0 &&
          !tours.some((t) => t.name === this.practice.practiceTourName)
        ) {
          this.practice.practiceTourName = tours[0].name;
        }
        this.statusMessage = `Saved ${res.graph!.manifest_file || 'manifest.yaml'}`;
      });
      if (this.practice.practiceSession.stage !== 'running') {
        await this.practice.refreshPracticePool();
      }
    }
    return res;
  }

  async jumpToValidationIssue(issue: graph.ValidationIssueDTO) {
    if (issue.guide_id && this.graph?.guides.some((g) => g.id === issue.guide_id)) {
      this.setWorkspaceMode('graph');
      this.setGraphCenterView('reader');
      await this.selectGuide(issue.guide_id, {
        preservePractice: this.practice.practiceSession.stage === 'running'
      });
      if (issue.code === 'guide_frontmatter_parse') {
        this.startEditingGuide({ rawMode: true });
      } else if (issue.line && issue.line > 0) {
        const clamped = Math.min(issue.line, Math.max(1, this.guideBodyLines.length));
        this.startLine = clamped;
        this.endLine = clamped;
      }
      if (this.isCompactViewport) {
        this.showHealthDrawer = false;
      }
      return;
    }

    if (!issue.guide_id) {
      this.showHealthDrawer = false;
      this.openSettingsModal(issue.field === 'tours' ? 'tours' : 'manifest');
    }
  }

  // --- Guide Authoring Draft, Atomic Save & Conflict Management ---

  get isGuideEditing(): boolean {
    return Boolean(
      this.guideDraft?.editing &&
        this.selectedGuide &&
        this.guideDraft.guideId === this.selectedGuide.id
    );
  }

  get isGuideDraftDirty(): boolean {
    if (!this.isGuideEditing || !this.guideDraft) return false;
    return computeGuideDraftDirty(this.guideDraft, this.guideDraft.baselineGuide);
  }

  startEditingGuide(options?: { rawMode?: boolean; splitPreview?: boolean }) {
    if (!this.selectedGuide) return;
    this.setWorkspaceMode('graph');
    this.setGraphCenterView('reader');
    const detail = this.selectedGuide;
    const hasParseError = Boolean(detail.parse_error && detail.parse_error.trim() !== '');
    const rawMode = hasParseError ? true : (options?.rawMode ?? false);
    const snap = createGuideDraftSnapshot(detail);
    this.guideDraft = {
      ...snap,
      guideId: detail.id,
      editing: true,
      splitPreview: rawMode ? false : (options?.splitPreview ?? false),
      rawMode,
      loadedModifiedAt: detail.modified_at || 0,
      baselineGuide: detail,
      externalConflict: false,
      externalDiskGuide: null,
      saving: false,
      blockingIssues: [],
      errorMessage: ''
    };
  }

  initializeGuideFrontmatter() {
    if (!this.selectedGuide) return;
    if (this.selectedGuide.parse_error) {
      this.startEditingGuide({ rawMode: true });
      return;
    }
    this.startEditingGuide({ rawMode: false, splitPreview: false });
    this.rightPaneOpen = true;
    this.activeRightTab = 'inspector';
  }

  exitGuideEditMode(force = false) {
    if (!this.guideDraft) return;
    if (!force && this.isGuideDraftDirty) {
      this.runWithUnsavedGuard('exit Edit mode', () => {
        this.guideDraft = null;
      });
      return;
    }
    this.guideDraft = null;
  }

  runWithUnsavedGuard(
    actionLabel: string,
    onContinue: () => Promise<void> | void,
    confirmLabel?: string
  ) {
    if (!this.isGuideDraftDirty) {
      void onContinue();
      return;
    }
    this.pendingUnsavedGuard = { actionLabel, confirmLabel, onContinue };
  }

  syncUnsavedChangesToHost(dirty: boolean) {
    if (typeof window !== 'undefined' && (window as any).go?.main?.App?.SetHasUnsavedChanges) {
      void SetHasUnsavedChanges(dirty).catch(() => {
        // Ignore when running outside the Wails desktop host.
      });
    }
  }

  handleWindowCloseRequested() {
    this.runWithUnsavedGuard(
      'close Quest Studio',
      async () => {
        if (typeof window !== 'undefined' && (window as any).go?.main?.App?.ConfirmClose) {
          await ConfirmClose();
        }
      },
      'Save & Quit'
    );
  }

  async resolveUnsavedGuard(choice: 'cancel' | 'discard' | 'save') {
    const pending = this.pendingUnsavedGuard;
    if (!pending) return;

    if (choice === 'cancel') {
      this.pendingUnsavedGuard = null;
      return;
    }

    if (choice === 'discard') {
      this.pendingUnsavedGuard = null;
      this.guideDraft = null;
      await pending.onContinue();
      return;
    }

    // choice === 'save'
    this.pendingUnsavedGuard = null;
    const ok = await this.saveGuideDraft();
    if (ok) {
      this.guideDraft = null;
      await pending.onContinue();
    }
  }

  private clearDraftErrors() {
    if (!this.guideDraft) return;
    if (this.guideDraft.blockingIssues.length > 0) {
      this.guideDraft.blockingIssues = [];
    }
    if (this.guideDraft.errorMessage) {
      this.guideDraft.errorMessage = '';
    }
  }

  clearGuideDraftErrors() {
    this.clearDraftErrors();
  }

  updateGuideDraftBody(body: string) {
    if (!this.guideDraft) return;
    this.guideDraft.body = body;
    this.clearDraftErrors();
  }

  updateGuideDraftRawContent(rawContent: string) {
    if (!this.guideDraft) return;
    this.guideDraft.rawContent = rawContent;
    this.clearDraftErrors();
  }

  updateGuideDraftScope(scope: string) {
    if (!this.guideDraft) return;
    this.guideDraft.scope = scope;
    this.clearDraftErrors();
  }

  addGuideDraftTag(tag: string) {
    if (!this.guideDraft) return;
    const trimmed = tag.trim();
    if (!trimmed || this.guideDraft.tags.includes(trimmed)) return;
    this.guideDraft.tags = [...this.guideDraft.tags, trimmed];
    this.clearDraftErrors();
  }

  removeGuideDraftTag(tag: string) {
    if (!this.guideDraft) return;
    this.guideDraft.tags = this.guideDraft.tags.filter((t) => t !== tag);
    this.clearDraftErrors();
  }

  addGuideDraftPrerequisite(prereqId: string) {
    if (!this.guideDraft) return;
    const trimmed = prereqId.trim();
    if (!trimmed || this.guideDraft.prerequisites.includes(trimmed)) return;
    this.guideDraft.prerequisites = [...this.guideDraft.prerequisites, trimmed];
    this.clearDraftErrors();
  }

  removeGuideDraftPrerequisite(prereqId: string) {
    if (!this.guideDraft) return;
    this.guideDraft.prerequisites = this.guideDraft.prerequisites.filter((p) => p !== prereqId);
    this.clearDraftErrors();
  }

  addGuideDraftSubGuide(sg: EditableSubGuide) {
    if (!this.guideDraft) return;
    this.guideDraft.sub_guides = [...this.guideDraft.sub_guides, { ...sg }];
    this.clearDraftErrors();
  }

  updateGuideDraftSubGuide(index: number, sg: EditableSubGuide) {
    if (!this.guideDraft || index < 0 || index >= this.guideDraft.sub_guides.length) return;
    this.guideDraft.sub_guides = this.guideDraft.sub_guides.map((item, i) =>
      i === index ? { ...sg } : item
    );
    this.clearDraftErrors();
  }

  removeGuideDraftSubGuide(index: number) {
    if (!this.guideDraft) return;
    this.guideDraft.sub_guides = this.guideDraft.sub_guides.filter((_, i) => i !== index);
    this.clearDraftErrors();
  }

  toggleGuideSplitPreview() {
    if (!this.guideDraft) return;
    this.guideDraft.splitPreview = !this.guideDraft.splitPreview;
  }

  toggleGuideRawMode() {
    if (!this.guideDraft) return;
    const draft = this.guideDraft;
    if (!draft.rawMode) {
      // Carry structured edits cleanly into Raw File mode
      draft.rawContent = this.isGuideDraftDirty
        ? serializeStructuredToRaw(draft)
        : draft.baselineGuide.raw_content || serializeStructuredToRaw(draft);
      draft.rawMode = true;
      draft.splitPreview = false;
      this.clearDraftErrors();
      return;
    }

    // Switching Raw -> Structured: block if the file on disk still has a YAML parse error
    if (draft.baselineGuide.parse_error) {
      this.statusMessage = 'Fix YAML frontmatter syntax and save before switching to Structured Editor';
      return;
    }

    // Switching Raw -> Structured: guard if raw edits are unsaved
    if (this.isGuideDraftDirty) {
      this.runWithUnsavedGuard('switch back to structured mode', () => {
        if (this.selectedGuide) {
          this.startEditingGuide({ rawMode: false, splitPreview: false });
        }
      });
      return;
    }

    const fresh = createGuideDraftSnapshot(draft.baselineGuide);
    this.guideDraft = {
      ...draft,
      ...fresh,
      rawMode: false
    };
    this.clearDraftErrors();
  }

  setActiveLineRange(start: number | null, end: number | null) {
    this.startLine = start;
    this.endLine = end;
  }

  async saveGuideDraft(): Promise<boolean> {
    if (!this.graphDir || !this.guideDraft || this.guideDraft.saving) return false;
    const draft = this.guideDraft;
    draft.saving = true;
    draft.blockingIssues = [];
    draft.errorMessage = '';

    try {
      const payload = graph.SaveGuideRequest.createFrom({
        id: draft.guideId,
        raw_mode: draft.rawMode,
        raw_content: draft.rawContent,
        scope: draft.scope,
        body: draft.body,
        prerequisites: draft.prerequisites,
        sub_guides: draft.sub_guides,
        tags: draft.tags
      });
      const res = await SaveGuide(this.graphDir, payload);

      if (!res.saved) {
        const errs = (res.validation?.issues || []).filter((iss) => iss.severity === 'error');
        runInAction(() => {
          if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
            this.guideDraft.blockingIssues = errs;
            if (errs.length === 0) {
              this.guideDraft.errorMessage = 'Save blocked by validation errors.';
            }
          }
          this.statusMessage = `Save blocked (${errs.length || 1} validation error${errs.length === 1 ? '' : 's'})`;
        });
        return false;
      }

      const savedGuide = res.guide || (await GetGuide(this.graphDir, draft.guideId));
      const lp = await GetLearningPath(this.graphDir, draft.guideId);

      runInAction(() => {
        if (res.graph) {
          this.graph = res.graph;
        }
        this.validationResult = res.validation;
        if (res.stats) {
          this.graphStats = res.stats;
        }
        this.selectedGuide = savedGuide;
        this.guideBodyLines = savedGuide.body ? savedGuide.body.split('\n') : [];
        this.guideRenderedBlocks = parseMarkdownBlocksWithLines(savedGuide.body || '');
        this.learningPath = lp;

        if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
          const fresh = createGuideDraftSnapshot(savedGuide);
          this.guideDraft = {
            ...fresh,
            guideId: savedGuide.id,
            editing: true,
            splitPreview: this.guideDraft.splitPreview,
            rawMode: this.guideDraft.rawMode,
            loadedModifiedAt: savedGuide.modified_at || 0,
            baselineGuide: savedGuide,
            externalConflict: false,
            externalDiskGuide: null,
            saving: false,
            blockingIssues: [],
            errorMessage: ''
          };
        }
        this.statusMessage = `Saved "${savedGuide.id}"`;
        const issueToast = formatGuideSaveIssuesToast('Saved', savedGuide.id, res.validation);
        if (issueToast) {
          this.showToast(issueToast.message, { detail: issueToast.detail, tone: 'warning' });
        }
      });

      if (this.practice.practiceSession.stage !== 'running') {
        await this.practice.refreshPracticePool();
      }
      return true;
    } catch (err: any) {
      runInAction(() => {
        if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
          this.guideDraft.errorMessage = String(err?.message || err || 'Failed to save guide');
        }
        this.statusMessage = `Save error: ${err}`;
      });
      return false;
    } finally {
      runInAction(() => {
        if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
          this.guideDraft.saving = false;
        }
      });
    }
  }

  async reloadGuideDraftFromDisk() {
    if (!this.graphDir || !this.guideDraft) return;
    const draft = this.guideDraft;
    try {
      const diskGuide = draft.externalDiskGuide || (await GetGuide(this.graphDir, draft.guideId));
      runInAction(() => {
        this.selectedGuide = diskGuide;
        this.guideBodyLines = diskGuide.body ? diskGuide.body.split('\n') : [];
        this.guideRenderedBlocks = parseMarkdownBlocksWithLines(diskGuide.body || '');
        const fresh = createGuideDraftSnapshot(diskGuide);
        this.guideDraft = {
          ...fresh,
          guideId: diskGuide.id,
          editing: true,
          splitPreview: draft.splitPreview,
          rawMode: draft.rawMode,
          loadedModifiedAt: diskGuide.modified_at || 0,
          baselineGuide: diskGuide,
          externalConflict: false,
          externalDiskGuide: null,
          saving: false,
          blockingIssues: [],
          errorMessage: ''
        };
        this.statusMessage = `Reloaded "${diskGuide.id}" from disk`;
      });
    } catch (err: any) {
      this.statusMessage = `Reload error: ${err}`;
    }
  }

  keepLocalGuideDraft() {
    if (!this.guideDraft) return;
    this.guideDraft.externalConflict = false;
    this.guideDraft.externalDiskGuide = null;
    this.statusMessage = 'Keeping local edits — press Ctrl+S to save';
  }

  /**
   * Atomically updates a guide's prerequisites and/or sub_guides (used by Metro Map quick actions)
   * through the strictly-validated SaveGuide backend RPC.
   */
  async mutateGuideEdges(
    guideId: string,
    mutator: (detail: graph.GuideDetailDTO) => {
      prerequisites: string[];
      sub_guides: EditableSubGuide[];
    }
  ): Promise<graph.GraphMutationResultDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    const detail = await GetGuide(this.graphDir, guideId);
    const next = mutator(detail);

    const payload = graph.SaveGuideRequest.createFrom({
      id: detail.id,
      raw_mode: false,
      raw_content: '',
      scope: detail.scope,
      body: detail.body,
      prerequisites: next.prerequisites,
      sub_guides: next.sub_guides,
      tags: detail.tags || []
    });

    const res = await SaveGuide(this.graphDir, payload);
    if (res.saved && res.graph) {
      const updatedGuide = res.guide || (await GetGuide(this.graphDir, guideId));
      const lp =
        this.selectedGuideId === guideId
          ? await GetLearningPath(this.graphDir, guideId)
          : this.learningPath;

      runInAction(() => {
        this.graph = res.graph!;
        this.validationResult = res.validation;
        if (res.stats) this.graphStats = res.stats;
        if (this.selectedGuideId === guideId) {
          this.selectedGuide = updatedGuide;
          this.learningPath = lp;
          if (this.guideDraft && this.guideDraft.guideId === guideId && !this.isGuideDraftDirty) {
            const fresh = createGuideDraftSnapshot(updatedGuide);
            this.guideDraft = {
              ...fresh,
              guideId: updatedGuide.id,
              editing: true,
              splitPreview: this.guideDraft.splitPreview,
              rawMode: this.guideDraft.rawMode,
              loadedModifiedAt: updatedGuide.modified_at || 0,
              baselineGuide: updatedGuide,
              externalConflict: false,
              externalDiskGuide: null,
              saving: false,
              blockingIssues: [],
              errorMessage: ''
            };
          }
        }
        this.statusMessage = `Updated links for "${guideId}"`;
        const issueToast = formatGuideSaveIssuesToast('Updated', guideId, res.validation);
        if (issueToast) {
          this.showToast(issueToast.message, { detail: issueToast.detail, tone: 'warning' });
        }
      });

      if (this.practice.practiceSession.stage !== 'running') {
        await this.practice.refreshPracticePool();
      }
    }
    return res;
  }

  // --- Guide Lifecycle Modals & Mutations (Create, Move, Rename, Delete) ---

  openNewGuideModal(defaultFolder = '') {
    if (!this.graph) return;
    this.runWithUnsavedGuard('create a new guide', () => {
      this.newGuideDefaultFolder = defaultFolder;
      this.showNewGuideModal = true;
    });
  }

  closeNewGuideModal() {
    this.showNewGuideModal = false;
  }

  openRenameGuideModal(guideId: string) {
    if (!this.graph || !guideId) return;
    this.runWithUnsavedGuard(`rename "${guideId}"`, () => {
      this.lifecycleModal = { type: 'rename', guideId };
    });
  }

  openMoveGuideModal(guideId: string) {
    if (!this.graph || !guideId) return;
    this.runWithUnsavedGuard(`move "${guideId}"`, () => {
      this.lifecycleModal = { type: 'move', guideId };
    });
  }

  openDeleteGuideModal(guideId: string) {
    if (!this.graph || !guideId) return;
    this.runWithUnsavedGuard(`delete "${guideId}"`, () => {
      this.lifecycleModal = { type: 'delete', guideId };
    });
  }

  closeLifecycleModal() {
    this.lifecycleModal = null;
  }

  async createGuide(input: {
    id: string;
    folder_path: string;
    scope: string;
    body: string;
    prerequisites: string[];
    sub_guides: EditableSubGuide[];
    tags: string[];
  }): Promise<graph.GraphMutationResultDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    const payload = graph.CreateGuideRequest.createFrom(input);
    const res = await CreateGuide(this.graphDir, payload);
    if (res.saved && res.graph && res.guide) {
      const folders = (await ListGuideFolders(this.graphDir)) || [];
      runInAction(() => {
        this.graph = res.graph!;
        this.validationResult = res.validation;
        if (res.stats) this.graphStats = res.stats;
        this.guideFolders = folders;
        this.showNewGuideModal = false;
      });
      this.setWorkspaceMode('graph');
      this.setGraphCenterView('reader');
      await this.selectGuide(res.guide.id, { force: true });
      this.startEditingGuide();
      this.statusMessage = `Created guide "${res.guide.id}"`;
      const issueToast = formatGuideSaveIssuesToast('Created', res.guide.id, res.validation);
      if (issueToast) {
        this.showToast(issueToast.message, { detail: issueToast.detail, tone: 'warning' });
      }
      await this.curriculum.refreshInPlace();
    }
    return res;
  }

  async moveGuide(guideId: string, targetFolder: string): Promise<graph.GraphMutationResultDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    const res = await MoveGuide(this.graphDir, guideId, targetFolder);
    if (res.saved && res.graph) {
      const folders = (await ListGuideFolders(this.graphDir)) || [];
      runInAction(() => {
        this.graph = res.graph!;
        this.validationResult = res.validation;
        if (res.stats) this.graphStats = res.stats;
        this.guideFolders = folders;
        if (this.selectedGuideId === guideId && res.guide) {
          this.selectedGuide = res.guide;
        }
        this.lifecycleModal = null;
        this.statusMessage = targetFolder
          ? `Moved "${guideId}" to ${targetFolder}/`
          : `Moved "${guideId}" to workspace root`;
      });
    }
    return res;
  }

  showToast(
    message: string,
    options?: { detail?: string; tone?: ToastItem['tone']; durationMs?: number }
  ): number {
    const id = this.nextToastId++;
    const toast: ToastItem = {
      id,
      message,
      detail: options?.detail,
      tone: options?.tone ?? 'info'
    };
    this.toasts = [...this.toasts.slice(-3), toast];
    const durationMs = options?.durationMs ?? 5000;
    if (durationMs > 0) {
      const timer = setTimeout(() => {
        this.dismissToast(id);
      }, durationMs);
      this.toastTimers.set(id, timer);
    }
    return id;
  }

  dismissToast(id: number) {
    const timer = this.toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.toastTimers.delete(id);
    }
    this.toasts = this.toasts.filter((t) => t.id !== id);
  }

  async previewRenameGuide(oldId: string, newId: string): Promise<workspace.ImpactPreviewDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    return await PreviewRenameGuide(this.graphDir, oldId, newId);
  }

  async renameGuide(oldId: string, newId: string): Promise<graph.GraphMutationResultDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    let impactPreview: workspace.ImpactPreviewDTO | null = null;
    try {
      impactPreview = await PreviewRenameGuide(this.graphDir, oldId, newId);
    } catch {
      impactPreview = null;
    }
    const res = await RenameGuide(this.graphDir, oldId, newId);
    if (res.saved && res.graph) {
      const wasSelected = this.selectedGuideId === oldId;
      const impactDetail = formatRenameImpactDetail(impactPreview);
      runInAction(() => {
        this.graph = res.graph!;
        this.validationResult = res.validation;
        if (res.stats) this.graphStats = res.stats;
        this.guideDraft = null;
        this.lifecycleModal = null;
        if (this.practice.practiceAnchorGuideId === oldId) {
          this.practice.practiceAnchorGuideId = newId;
        }
        this.statusMessage = impactDetail
          ? `Renamed "${oldId}" → "${newId}" · ${impactDetail}`
          : `Renamed "${oldId}" → "${newId}"`;
        this.showToast(`Renamed "${oldId}" → "${newId}"`, {
          detail: impactDetail,
          tone: 'success'
        });
      });
      await this.practice.loadPracticeHistory();
      await this.curriculum.refreshInPlace();
      if (wasSelected) {
        await this.selectGuide(newId, { force: true });
      } else if (this.selectedGuideId) {
        await this.selectGuide(this.selectedGuideId, { force: true, preserveAnchor: true });
      }
    }
    return res;
  }

  async previewDeleteGuide(
    guideId: string,
    unlinkReferences: boolean
  ): Promise<workspace.ImpactPreviewDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    return await PreviewDeleteGuide(this.graphDir, guideId, unlinkReferences);
  }

  async deleteGuide(
    guideId: string,
    opts: { unlink_references: boolean; item_action: 'delete' | 'orphan' }
  ): Promise<graph.GraphMutationResultDTO> {
    if (!this.graphDir) throw new Error('No workspace loaded');
    const payload = workspace.DeleteGuideOptions.createFrom(opts);
    const res = await DeleteGuide(this.graphDir, guideId, payload);
    if (res.saved && res.graph) {
      const wasSelected = this.selectedGuideId === guideId;
      const folders = (await ListGuideFolders(this.graphDir)) || [];
      runInAction(() => {
        this.graph = res.graph!;
        this.validationResult = res.validation;
        if (res.stats) this.graphStats = res.stats;
        this.guideFolders = folders;
        this.guideDraft = null;
        this.lifecycleModal = null;
        this.statusMessage = `Deleted guide "${guideId}"`;
      });
      await this.practice.loadPracticeHistory();
      await this.curriculum.refreshInPlace();
      if (wasSelected) {
        if (res.graph.guides.length > 0) {
          await this.selectGuide(res.graph.guides[0].id, { force: true });
        } else {
          runInAction(() => {
            this.selectedGuideId = '';
            this.selectedGuide = null;
            this.guideBodyLines = [];
            this.guideRenderedBlocks = [];
            this.learningPath = [];
            this.quizItems = [];
            this.startLine = null;
            this.endLine = null;
            this.practice.practiceAnchorGuideId = '';
            this.practice.practicePool = [];
          });
        }
      } else if (this.selectedGuideId) {
        await this.selectGuide(this.selectedGuideId, { force: true, preserveAnchor: true });
      }
    }
    return res;
  }

  async handleLoadGraph(dir: string, options?: { force?: boolean }) {
    if (!dir) return;
    if (!options?.force && this.isGuideDraftDirty) {
      this.runWithUnsavedGuard('open another workspace', async () => {
        await this.handleLoadGraph(dir, { force: true });
      });
      return;
    }
    try {
      this.statusMessage = 'Loading graph...';
      this.guideDraft = null;
      this.graphDir = dir;
      this.graph = await LoadGraph(dir);
      this.practice.resetForWorkspace();
      this.practice.practiceTourName = this.graph?.tours?.[0]?.name || '';
      if (
        this.practice.practiceScope === 'tour' &&
        (!this.graph?.tours || this.graph.tours.length === 0)
      ) {
        this.practice.practiceScope = 'guide';
      }
      await this.loadRecents();
      await this.refreshGraphHealth();
      await this.practice.loadPracticeHistory();
      await this.quiz.loadQuizHistory();
      this.quiz.selectedQuizId = '';
      this.quiz.selectedQuiz = null;
      this.quizSidebarOpen = !this.isCompactViewport;
      this.quiz.quizSession.resetToOverview();
      this.curriculum.selectedCurriculumId = '';
      this.curriculum.selectedCurriculum = null;
      this.curriculum.selectedCurriculumUnitId = '';
      await this.quiz.loadStandaloneQuizzes(true);
      await this.curriculum.loadCurriculums(true);
      if (
        this.workspaceMode === 'curriculums' &&
        this.curriculum.curriculums.length === 0 &&
        !this.curriculum.curriculumsError
      ) {
        this.workspaceMode = 'graph';
      }
      if (this.graph && this.graph.guides.length > 0) {
        this.practice.practiceAnchorGuideId = this.graph.guides[0].id;
        await this.selectGuide(this.graph.guides[0].id);
        await this.practice.refreshPracticePool();
      } else {
        this.selectedGuideId = '';
        this.selectedGuide = null;
        this.practice.practiceAnchorGuideId = '';
        this.practice.practicePool = [];
      }
      this.statusMessage = `Loaded "${this.graph?.title}" (${this.graph?.guides.length} guides)`;
    } catch (err: any) {
      this.statusMessage = `Error: ${err}`;
    }
  }

  /**
   * Non-destructively reloads changed parts of the open workspace from disk.
   * Preserves the active guide, unsaved Question Builder drafts, and any running Practice/Quiz session.
   */
  async refreshWorkspace(
    changes: WorkspaceChangeFlags = { graph: true, items: true, quizzes: true, curriculums: true },
    silent = false
  ) {
    if (!this.graphDir) return;

    if (this.refreshInFlight) {
      this.pendingRefresh = {
        graph: Boolean(this.pendingRefresh?.graph || changes.graph),
        items: Boolean(this.pendingRefresh?.items || changes.items),
        quizzes: Boolean(this.pendingRefresh?.quizzes || changes.quizzes),
        curriculums: Boolean(this.pendingRefresh?.curriculums || changes.curriculums)
      };
      return;
    }

    this.refreshInFlight = true;
    try {
      const updatedParts: string[] = [];

      if (changes.graph) {
        const updatedGraph = await LoadGraph(this.graphDir);
        this.graph = updatedGraph;

        const validScopes = new Set(updatedGraph.scopes || []);
        this.practice.pruneFilterScopes(validScopes);
        const tours = updatedGraph.tours || [];
        if (this.practice.practiceScope === 'tour' && tours.length === 0) {
          this.practice.practiceScope = 'guide';
          this.practice.practiceTourName = '';
        } else if (
          tours.length > 0 &&
          !tours.some((t) => t.name === this.practice.practiceTourName)
        ) {
          this.practice.practiceTourName = tours[0].name;
        }

        const guideStillExists = Boolean(
          this.selectedGuideId && updatedGraph.guides.some((g) => g.id === this.selectedGuideId)
        );
        if (guideStillExists) {
          const diskGuide = await GetGuide(this.graphDir, this.selectedGuideId);
          if (this.isGuideEditing && this.guideDraft) {
            const diskChanged =
              normalizeLineEndings(diskGuide.raw_content || '') !==
              normalizeLineEndings(this.guideDraft.baselineGuide.raw_content || '');

            if (this.isGuideDraftDirty) {
              if (diskChanged) {
                this.guideDraft.externalConflict = true;
                this.guideDraft.externalDiskGuide = diskGuide;
                this.statusMessage = `"${this.selectedGuideId}" was modified externally on disk`;
              }
            } else {
              this.selectedGuide = diskGuide;
              this.guideBodyLines = diskGuide?.body ? diskGuide.body.split('\n') : [];
              this.guideRenderedBlocks = parseMarkdownBlocksWithLines(diskGuide?.body || '');
              const fresh = createGuideDraftSnapshot(diskGuide);
              this.guideDraft = {
                ...fresh,
                guideId: diskGuide.id,
                editing: true,
                splitPreview: this.guideDraft.splitPreview,
                rawMode: this.guideDraft.rawMode,
                loadedModifiedAt: diskGuide.modified_at || 0,
                baselineGuide: diskGuide,
                externalConflict: false,
                externalDiskGuide: null,
                saving: false,
                blockingIssues: [],
                errorMessage: ''
              };
            }
          } else {
            this.selectedGuide = diskGuide;
            this.guideBodyLines = this.selectedGuide?.body ? this.selectedGuide.body.split('\n') : [];
            this.guideRenderedBlocks = parseMarkdownBlocksWithLines(this.selectedGuide?.body || '');
          }
          this.learningPath = await GetLearningPath(this.graphDir, this.selectedGuideId);
          this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuideId);

          // Clamp active line selection if the guide became shorter
          if (!this.isGuideDraftDirty) {
            const maxLine = this.guideBodyLines.length;
            if (maxLine === 0) {
              this.startLine = null;
              this.endLine = null;
            } else {
              if (this.startLine !== null && this.startLine > maxLine) {
                this.startLine = maxLine;
              }
              if (this.endLine !== null && this.endLine > maxLine) {
                this.endLine = maxLine;
              }
            }
          }
        } else if (updatedGraph.guides.length > 0) {
          this.guideDraft = null;
          await this.selectGuide(updatedGraph.guides[0].id, {
            preservePractice: this.practice.practiceSession.stage === 'running',
            force: true
          });
        } else {
          this.guideDraft = null;
          this.selectedGuideId = '';
          this.selectedGuide = null;
          this.guideBodyLines = [];
          this.guideRenderedBlocks = [];
          this.learningPath = [];
          this.quizItems = [];
          this.startLine = null;
          this.endLine = null;
        }

        if (this.practice.practiceSession.stage !== 'running') {
          await this.practice.refreshPracticePool();
        }
        await this.refreshGraphHealth();
        updatedParts.push('graph');
      } else if (changes.items) {
        if (this.selectedGuideId) {
          this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuideId);
        }
        if (this.practice.practiceSession.stage !== 'running') {
          await this.practice.refreshPracticePool();
        }
        updatedParts.push('items');
      }

      if (changes.quizzes) {
        await this.quiz.refreshInPlace();
        updatedParts.push('quizzes');
      }

      if (changes.curriculums || changes.graph || changes.items || changes.quizzes) {
        await this.curriculum.refreshInPlace();
        if (changes.curriculums) {
          updatedParts.push('curriculums');
        }
      }

      if (updatedParts.length > 0) {
        this.statusMessage = silent
          ? `Synced ${updatedParts.join(', ')} from disk`
          : `Reloaded workspace (${this.graph?.guides.length || 0} guides, ${this.quiz.standaloneQuizzes.length} quizzes)`;
      }
    } catch (err: any) {
      this.statusMessage = `Reload error: ${err}`;
    } finally {
      this.refreshInFlight = false;
      if (this.pendingRefresh) {
        const next = this.pendingRefresh;
        this.pendingRefresh = null;
        void this.refreshWorkspace(next, true);
      }
    }
  }

  setWorkspaceMode(mode: WorkspaceMode) {
    this.workspaceMode = mode;
    if (this.isCompactViewport) {
      this.leftPaneOpen = false;
      this.rightPaneOpen = false;
      this.quizSidebarOpen = false;
      this.curriculumSidebarOpen = false;
      this.curriculumInspectorOpen = false;
    }
    if (mode === 'curriculums') {
      void this.curriculum.refreshInPlace();
    }
  }

  setGraphCenterView(view: GraphCenterView) {
    this.graphCenterView = view;
  }

  toggleGraphCenterView() {
    this.graphCenterView = this.graphCenterView === 'map' ? 'reader' : 'map';
  }

  resetMetroMapState(graphKey: string) {
    this.metroMapGraphKey = graphKey;
    this.metroMapLocalMode = true;
    this.metroMapEnabledScopes = null;
    this.metroMapExpandedStationIds = [];
    this.metroMapExpandAll = false;
    this.metroMapTransform = null;
    this.metroMapLastSelectedGuideId = null;
  }

  async handleNativeFolderPick() {
    try {
      const selected = await SelectGraphDirectory();
      if (selected) {
        await this.handleLoadGraph(selected);
      }
    } catch (err: any) {
      this.statusMessage = `Folder picker error: ${err}`;
    }
  }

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

  applySegmentRange(segmentStr: string) {
    const bounds = this.parseSegmentBounds(segmentStr);
    if (bounds) {
      this.startLine = bounds[0];
      this.endLine = bounds[1];
    } else {
      this.startLine = null;
      this.endLine = null;
    }
  }

  async selectGuide(
    id: string,
    options?: { preservePractice?: boolean; preserveAnchor?: boolean; force?: boolean }
  ) {
    const preservePractice = options?.preservePractice ?? false;
    const preserveAnchor = options?.preserveAnchor ?? false;
    const force = options?.force ?? false;

    const guideChanged = this.selectedGuideId !== id;
    if (guideChanged && !force && !preservePractice && this.isGuideDraftDirty) {
      this.runWithUnsavedGuard(`switch to "${id}"`, async () => {
        await this.selectGuide(id, { ...options, force: true });
      });
      return;
    }
    if (guideChanged) {
      this.guideDraft = null;
    }

    this.selectedGuideId = id;
    if (!preserveAnchor) {
      this.startLine = null;
      this.endLine = null;
    }
    if (this.isCompactViewport && !preservePractice) {
      this.leftPaneOpen = false;
    }
    const practiceRunning = this.practice.practiceSession.stage === 'running';
    if (!preservePractice) {
      if (!practiceRunning) {
        this.practice.practiceAnchorGuideId = id;
      }
      if (guideChanged) {
        this.builder.resetBuilderForm(true);
      }
    }

    try {
      this.selectedGuide = await GetGuide(this.graphDir, id);
      this.guideBodyLines = this.selectedGuide?.body ? this.selectedGuide.body.split('\n') : [];
      this.guideRenderedBlocks = parseMarkdownBlocksWithLines(this.selectedGuide?.body || '');
      this.quizItems = await GetQuizItems(this.graphDir, id);
      this.learningPath = await GetLearningPath(this.graphDir, id);

      // Update Overview/Summary pool when manually switching guides, but lock active Running sessions
      if (
        !preservePractice &&
        !practiceRunning &&
        this.practice.practiceScope !== 'graph' &&
        this.practice.practiceScope !== 'tour'
      ) {
        if (this.practice.practiceSession.stage === 'summary') {
          this.practice.practiceSession.exitRun();
        }
        await this.practice.refreshPracticePool();
      }
    } catch (err: any) {
      this.statusMessage = `Failed to load guide: ${err}`;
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

  handleBlockAnchorClick(blk: RenderedGuideBlock, e: { shiftKey?: boolean }) {
    if (e.shiftKey && this.startLine !== null) {
      const curEnd = this.endLine ?? this.startLine;
      this.startLine = Math.min(this.startLine, blk.startLine);
      this.endLine = Math.max(curEnd, blk.endLine);
    } else {
      this.startLine = blk.startLine;
      this.endLine = blk.endLine;
    }
  }

  handleLineClick(lineNum: number) {
    if (this.startLine === null || (this.startLine !== null && this.endLine !== null)) {
      this.startLine = lineNum;
      this.endLine = null;
    } else {
      if (lineNum >= this.startLine) {
        this.endLine = lineNum;
      } else {
        this.endLine = this.startLine;
        this.startLine = lineNum;
      }
    }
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

  handleStudyKeydown(e: KeyboardEvent): boolean {
    if (
      this.showCommandPalette ||
      this.showNewGraphModal ||
      this.showSettingsModal ||
      this.showHealthDrawer ||
      this.showNewGuideModal ||
      this.lifecycleModal ||
      this.pendingUnsavedGuard ||
      this.isGuideEditing ||
      !this.graph
    ) {
      return false;
    }

    if (this.workspaceMode === 'quizzes') {
      return this.quiz.handleStudyKeydown(e);
    }

    if (this.workspaceMode === 'graph' && this.rightPaneOpen && this.activeRightTab === 'practice') {
      return this.practice.handleStudyKeydown(e);
    }

    return false;
  }
}

export const studio = new StudioState();
