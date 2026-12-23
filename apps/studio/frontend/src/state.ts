import { configure, makeAutoObservable, runInAction } from 'mobx';
import { parseMarkdownBlocksWithLines, type RenderedGuideBlock } from '@qst/ui/markdown';
import type { QstAppState, QstBackend } from '@qst/ui/backend';
import type { graph as uiGraph, quiz as uiQuiz, quizzes as uiQuizzes } from '@qst/ui/models';
import { computeLearningPath } from '@qst/ui/stores/graphAlgo';
import type { ResizablePanelId } from '@qst/ui/stores/panelWidths';
import { PracticeStore } from '@qst/ui/stores/practiceStore';
import { QuizStore } from '@qst/ui/stores/quizStore';
import {
  CreateGraphWorkspace,
  CreateGuide,
  DeleteGuide,
  GetGraphStats,
  GetGuide,
  GetLearningPath,
  GetQuizItems,
  GetRecentGraphs,
  ListGuideFolders,
  ListStandaloneQuizzes,
  LoadGraph,
  MoveGuide,
  PreviewDeleteGuide,
  PreviewRenameGuide,
  RenameGuide,
  SaveGuide,
  SelectGraphDirectory,
  SelectParentDirectory,
  UpdateManifest,
  ValidateGraph
} from '../wailsjs/go/main/App.js';
import { graph, quiz, workspace } from '../wailsjs/go/models';
import { WailsBackend } from './backend/wailsBackend';
import { BuilderStore } from './stores/builderStore';
import { StudioCurriculumStore } from './stores/curriculumStore';
import {
  EditorStore,
  type GuideDraftState,
  type PendingUnsavedGuard
} from './stores/editorStore';
import { formatRenameImpactDetail, type ManifestDraft } from './stores/graphHelpers';
import { formatGuideSaveIssuesToast, type EditableSubGuide } from './stores/guideEditorHelpers';
import { StudioLayoutStore, type ToastItem } from './stores/layoutStore';
import type {
  AnchorTiming,
  BuilderNotice,
  CardSnapshot,
  CurriculumInspectorTab,
  DeckStatusFilter,
  EditableBlank,
  EditableChoice,
  EditableMathSpec,
  EditableNumericSpec,
  EditablePair,
  EditableSpellingSpec,
  GraphCenterView,
  PracticeResultState,
  PracticeScope,
  QuizCardSnapshot,
  QuizDeckFilter,
  QuizStage,
  RightTab,
  SessionStage,
  ThemeMode,
  WorkspaceMode
} from './stores/types';

configure({ enforceActions: 'never' });

export type {
  AnchorTiming,
  BuilderNotice,
  CardSnapshot,
  CurriculumInspectorTab,
  DeckStatusFilter,
  EditableBlank,
  EditableChoice,
  EditableMathSpec,
  EditableNumericSpec,
  EditablePair,
  EditableSpellingSpec,
  GraphCenterView,
  GuideDraftState,
  PendingUnsavedGuard,
  PracticeResultState,
  PracticeScope,
  QuizCardSnapshot,
  QuizDeckFilter,
  QuizStage,
  ResizablePanelId,
  RightTab,
  SessionStage,
  ThemeMode,
  ToastItem,
  WorkspaceMode
};

export interface WorkspaceChangeFlags {
  graph?: boolean;
  items?: boolean;
  quizzes?: boolean;
  curriculums?: boolean;
}

export interface GuideLifecycleModalState {
  type: 'rename' | 'move' | 'delete';
  guideId: string;
}

class StudioState implements QstAppState {
  private refreshInFlight = false;
  private pendingRefresh: WorkspaceChangeFlags | null = null;
  private initPromise: Promise<void> | null = null;
  private allItems: uiQuiz.QuizItemDTO[] = [];

  readonly backend: QstBackend = new WailsBackend(() => this.graphDir);

  // Workspace & Top-Level Navigation State
  graphDir: string = '';
  graph: graph.GraphDTO | null = null;
  recentGraphs: string[] = [];
  workspaceMode: WorkspaceMode = 'graph';
  statusMessage: string = 'Ready';

  // Global Modals & Drawers
  showCommandPalette: boolean = false;
  showNewGraphModal: boolean = false;
  showSettingsModal: boolean = false;
  settingsInitialTab: 'manifest' | 'tours' = 'manifest';
  showHealthDrawer: boolean = false;
  healthInitialTab: 'issues' | 'stats' = 'issues';
  showNewGuideModal: boolean = false;
  newGuideDefaultFolder: string = '';
  newGuideDefaultId: string = '';
  lifecycleModal: GuideLifecycleModalState | null = null;

  // Graph Validation & Stats State
  validationResult: graph.ValidationResultDTO | null = null;
  graphStats: graph.GraphStatsDTO | null = null;
  guideFolders: string[] = [];

  // Selected Guide & Line-Anchor State
  selectedGuideId: string = '';
  selectedGuide: graph.GuideDetailDTO | null = null;
  guideBodyLines: string[] = [];
  guideRenderedBlocks: RenderedGuideBlock[] = [];
  learningPath: string[] = [];
  quizItems: quiz.QuizItemDTO[] = [];
  startLine: number | null = null;
  endLine: number | null = null;

  // Composed Domain Sub-Stores
  readonly layout: StudioLayoutStore;
  readonly editor: EditorStore;
  readonly builder: BuilderStore;
  readonly curriculum: StudioCurriculumStore;
  readonly quiz: QuizStore;
  readonly practice: PracticeStore;

  constructor() {
    const self = this;

    this.layout = new StudioLayoutStore({
      get storageNamespace() {
        return self.storageNamespace;
      },
      get selectedGuideId() {
        return self.selectedGuideId;
      },
      isQuizRunning: () => this.quiz.quizSession.stage === 'running',
      onGraphCenterViewChange: () => {},
      onThemeChange: (theme) => this.backend.setNativeTheme?.(theme)
    });

    this.editor = new EditorStore({
      get graphDir() {
        return self.graphDir;
      },
      get selectedGuide() {
        return self.selectedGuide;
      },
      setWorkspaceMode: (mode) => this.setWorkspaceMode(mode),
      setGraphCenterView: (view) => this.setGraphCenterView(view),
      openInspectorTab: () => {
        this.layout.rightPaneOpen = true;
        this.layout.activeRightTab = 'inspector';
      },
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      showToast: (msg, opts) => this.layout.showToast(msg, opts),
      applySelectedGuideDetail: (detail) => this.applySelectedGuideDetail(detail),
      onGuideSaved: async ({ savedGuide, learningPath, result }) => {
        runInAction(() => {
          if (result.graph) {
            this.graph = result.graph;
          }
          this.validationResult = result.validation;
          if (result.stats) {
            this.graphStats = result.stats;
          }
          this.applySelectedGuideDetail(savedGuide);
          this.learningPath = learningPath;
        });
        if (this.practice.practiceSession.stage !== 'running') {
          await this.practice.refreshPracticePool();
        }
      }
    });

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
        (this.layout as any).activeRightTab = 'questions';
        this.layout.rightPaneOpen = true;
        if (this.layout.isCompactViewport) {
          this.layout.leftPaneOpen = false;
        }
      },
      onQuizItemsMutated: async (guideId) => {
        const [guideItems, all] = await Promise.all([
          GetQuizItems(this.graphDir, guideId),
          this.backend.loadAllItems()
        ]);
        runInAction(() => {
          this.quizItems = guideItems;
          this.allItems = all;
        });
        if (this.practice.practiceSession.stage !== 'running') {
          await this.practice.refreshPracticePool();
        }
      }
    });

    this.curriculum = new StudioCurriculumStore({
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
      get graphDir() {
        return self.graphDir;
      },
      get isCompactViewport() {
        return self.layout.isCompactViewport;
      },
      get workspaceMode() {
        return self.workspaceMode;
      },
      set workspaceMode(mode) {
        self.workspaceMode = mode;
      },
      get activeCurriculumTab() {
        return self.layout.activeCurriculumTab;
      },
      set activeCurriculumTab(tab) {
        self.layout.activeCurriculumTab = tab;
      },
      get curriculumSidebarOpen() {
        return self.layout.curriculumSidebarOpen;
      },
      set curriculumSidebarOpen(open) {
        self.layout.curriculumSidebarOpen = open;
      },
      get curriculumInspectorOpen() {
        return self.layout.curriculumInspectorOpen;
      },
      set curriculumInspectorOpen(open) {
        self.layout.curriculumInspectorOpen = open;
      },
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      syncUrl: () => {},
      showToast: (msg, opts) => this.layout.showToast(msg, opts),
      selectGuide: (id) => this.selectGuide(id),
      selectStandaloneQuiz: (quizID) => this.quiz.selectStandaloneQuiz(quizID),
      openNewGuideModal: (defaultFolder, defaultId) =>
        this.openNewGuideModal(defaultFolder, defaultId)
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
      set workspaceMode(mode) {
        self.setWorkspaceMode(mode);
      },
      get quizSidebarOpen() {
        return self.layout.quizSidebarOpen;
      },
      set quizSidebarOpen(open) {
        self.layout.quizSidebarOpen = open;
      },
      setStatusMessage: (msg) => {
        this.statusMessage = msg;
      },
      syncUrl: () => {},
      reloadBundle: () => this.refreshStandaloneQuizzes(false),
      selectGuide: (id) => this.selectGuide(id)
    });

    this.practice = new PracticeStore({
      get backend() {
        return self.backend;
      },
      get graph() {
        return self.graph as unknown as uiGraph.GraphDTO | null;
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
      set workspaceMode(mode) {
        self.workspaceMode = mode;
      },
      get activeRightTab() {
        return self.layout.activeRightTab as any;
      },
      set activeRightTab(tab) {
        self.layout.activeRightTab = tab;
      },
      get rightPaneOpen() {
        return self.layout.rightPaneOpen;
      },
      set rightPaneOpen(open) {
        self.layout.rightPaneOpen = open;
      },
      get leftPaneOpen() {
        return self.layout.leftPaneOpen;
      },
      set leftPaneOpen(open) {
        self.layout.leftPaneOpen = open;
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
      applySegmentRange: (seg) => this.applySegmentRange(seg),
      syncUrl: () => {},
      selectGuide: (id, options) => this.selectGuide(id, options)
    });

    makeAutoObservable<
      StudioState,
      | 'refreshInFlight'
      | 'pendingRefresh'
      | 'initPromise'
      | 'allItems'
      | 'backend'
      | 'layout'
      | 'editor'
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
        allItems: false,
        backend: false,
        layout: false,
        editor: false,
        builder: false,
        curriculum: false,
        quiz: false,
        practice: false
      },
      { autoBind: true }
    );
  }

  get storageNamespace(): string {
    return this.graphDir || 'qst-studio';
  }

  get graphCenterView(): GraphCenterView {
    return this.layout.graphCenterView;
  }

  set graphCenterView(view: GraphCenterView) {
    this.layout.graphCenterView = view;
  }

  private async refreshStandaloneQuizzes(autoSelectFirst = false) {
    if (!this.graphDir) {
      this.quiz.setStandaloneQuizzes([]);
      return;
    }
    try {
      const list = (await ListStandaloneQuizzes(
        this.graphDir
      )) as unknown as uiQuizzes.StandaloneQuizSummaryDTO[];
      this.quiz.setStandaloneQuizzes(list || []);
      if (
        list &&
        list.length > 0 &&
        (autoSelectFirst || !list.some((q) => q.id === this.quiz.selectedQuizId))
      ) {
        await this.quiz.selectStandaloneQuiz(list[0].id, { skipUrlSync: true });
      }
    } catch (err: any) {
      this.quiz.standaloneQuizzesError = String(err?.message || err);
    }
  }

  private applySelectedGuideDetail(detail: graph.GuideDetailDTO | null) {
    this.selectedGuide = detail;
    this.guideBodyLines = detail?.body ? detail.body.split('\n') : [];
    this.guideRenderedBlocks = parseMarkdownBlocksWithLines(detail?.body || '');
  }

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
      await this.loadRecents();
      if (this.recentGraphs.length > 0) {
        await this.handleLoadGraph(this.recentGraphs[0]);
      }
    })();
    return this.initPromise;
  }

  async loadRecents() {
    try {
      this.recentGraphs = await GetRecentGraphs();
    } catch {
      this.recentGraphs = [];
    }
  }

  // --- Global Modal & Drawer Triggers ---

  openNewGraphModal() {
    this.editor.runWithUnsavedGuard('create a new knowledge graph', () => {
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

  // --- Graph Health, Manifest & Workspace Lifecycle ---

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
        this.editor.startEditingGuide({ rawMode: true });
      } else if (issue.line && issue.line > 0) {
        const clamped = Math.min(issue.line, Math.max(1, this.guideBodyLines.length));
        this.startLine = clamped;
        this.endLine = clamped;
      }
      if (this.layout.isCompactViewport) {
        this.showHealthDrawer = false;
      }
      return;
    }

    if (!issue.guide_id) {
      this.showHealthDrawer = false;
      this.openSettingsModal(issue.field === 'tours' ? 'tours' : 'manifest');
    }
  }

  setActiveLineRange(start: number | null, end: number | null) {
    this.startLine = start;
    this.endLine = end;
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
          this.editor.syncCleanDraftIfMatching(updatedGuide);
        }
        this.statusMessage = `Updated links for "${guideId}"`;
        const issueToast = formatGuideSaveIssuesToast('Updated', guideId, res.validation);
        if (issueToast) {
          this.layout.showToast(issueToast.message, { detail: issueToast.detail, tone: 'warning' });
        }
      });

      if (this.practice.practiceSession.stage !== 'running') {
        await this.practice.refreshPracticePool();
      }
    }
    return res;
  }

  // --- Guide Lifecycle Modals & Mutations (Create, Move, Rename, Delete) ---

  openNewGuideModal(defaultFolder = '', defaultId = '') {
    if (!this.graph) return;
    this.editor.runWithUnsavedGuard('create a new guide', () => {
      this.newGuideDefaultFolder = defaultFolder;
      this.newGuideDefaultId = defaultId;
      this.showNewGuideModal = true;
    });
  }

  closeNewGuideModal() {
    this.showNewGuideModal = false;
    this.newGuideDefaultId = '';
  }

  openRenameGuideModal(guideId: string) {
    if (!this.graph || !guideId) return;
    this.editor.runWithUnsavedGuard(`rename "${guideId}"`, () => {
      this.lifecycleModal = { type: 'rename', guideId };
    });
  }

  openMoveGuideModal(guideId: string) {
    if (!this.graph || !guideId) return;
    this.editor.runWithUnsavedGuard(`move "${guideId}"`, () => {
      this.lifecycleModal = { type: 'move', guideId };
    });
  }

  openDeleteGuideModal(guideId: string) {
    if (!this.graph || !guideId) return;
    this.editor.runWithUnsavedGuard(`delete "${guideId}"`, () => {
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
      this.editor.startEditingGuide();
      this.statusMessage = `Created guide "${res.guide.id}"`;
      const issueToast = formatGuideSaveIssuesToast('Created', res.guide.id, res.validation);
      if (issueToast) {
        this.layout.showToast(issueToast.message, { detail: issueToast.detail, tone: 'warning' });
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
        this.editor.clearDraft();
        this.lifecycleModal = null;
        if (this.practice.practiceAnchorGuideId === oldId) {
          this.practice.practiceAnchorGuideId = newId;
        }
        this.statusMessage = impactDetail
          ? `Renamed "${oldId}" → "${newId}" · ${impactDetail}`
          : `Renamed "${oldId}" → "${newId}"`;
        this.layout.showToast(`Renamed "${oldId}" → "${newId}"`, {
          detail: impactDetail,
          tone: 'success'
        });
      });
      await this.practice.loadHistory();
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
        this.editor.clearDraft();
        this.lifecycleModal = null;
        this.statusMessage = `Deleted guide "${guideId}"`;
      });
      await this.practice.loadHistory();
      await this.curriculum.refreshInPlace();
      if (wasSelected) {
        if (res.graph.guides.length > 0) {
          await this.selectGuide(res.graph.guides[0].id, { force: true });
        } else {
          runInAction(() => {
            this.selectedGuideId = '';
            this.applySelectedGuideDetail(null);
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

  // --- Workspace Loading & Disk Sync ---

  async handleLoadGraph(dir: string, options?: { force?: boolean }) {
    if (!dir) return;
    if (!options?.force && this.editor.isGuideDraftDirty) {
      this.editor.runWithUnsavedGuard('open another workspace', async () => {
        await this.handleLoadGraph(dir, { force: true });
      });
      return;
    }
    try {
      this.statusMessage = 'Loading graph...';
      this.editor.clearDraft();
      this.graphDir = dir;
      this.graph = await LoadGraph(dir);
      this.allItems = await this.backend.loadAllItems();
      this.practice.onGraphLoaded(this.graph as unknown as uiGraph.GraphDTO);
      this.practice.practiceTourName = this.graph?.tours?.[0]?.name || '';
      if (
        this.practice.practiceScope === 'tour' &&
        (!this.graph?.tours || this.graph.tours.length === 0)
      ) {
        this.practice.practiceScope = 'guide';
      }
      await this.loadRecents();
      await this.refreshGraphHealth();
      await this.practice.loadHistory();
      await this.quiz.loadHistory();
      this.quiz.selectedQuizId = '';
      this.quiz.selectedQuiz = null;
      this.layout.quizSidebarOpen = !this.layout.isCompactViewport;
      this.quiz.quizSession.resetToOverview();
      this.curriculum.selectedCurriculumId = '';
      this.curriculum.selectedUnitId = '';
      await this.refreshStandaloneQuizzes(true);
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
        this.applySelectedGuideDetail(null);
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
        this.allItems = await this.backend.loadAllItems();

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
          const handledByEditor = this.editor.handleExternalDiskChange(diskGuide);
          if (!handledByEditor) {
            this.applySelectedGuideDetail(diskGuide);
          }
          this.learningPath = await GetLearningPath(this.graphDir, this.selectedGuideId);
          this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuideId);

          if (!this.editor.isGuideDraftDirty) {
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
          this.editor.clearDraft();
          await this.selectGuide(updatedGraph.guides[0].id, {
            preservePractice: this.practice.practiceSession.stage === 'running',
            force: true
          });
        } else {
          this.editor.clearDraft();
          this.selectedGuideId = '';
          this.applySelectedGuideDetail(null);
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
        this.allItems = await this.backend.loadAllItems();
        if (this.selectedGuideId) {
          this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuideId);
        }
        if (this.practice.practiceSession.stage !== 'running') {
          await this.practice.refreshPracticePool();
        }
        updatedParts.push('items');
      }

      if (changes.quizzes) {
        await this.refreshStandaloneQuizzes(false);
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

  // --- Workspace Mode & Guide Selection ---

  setWorkspaceMode(mode: WorkspaceMode) {
    if (this.workspaceMode === 'curriculums' && mode !== 'curriculums' && this.curriculum.isDraftDirty) {
      this.curriculum.runWithUnsavedGuard(`switch to ${mode} mode`, () => {
        this.workspaceMode = mode;
        if (this.layout.isCompactViewport) {
          this.layout.closeMobileDrawers();
        }
      });
      return;
    }
    this.workspaceMode = mode;
    if (this.layout.isCompactViewport) {
      this.layout.closeMobileDrawers();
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

  clearLineAnchor() {
    this.startLine = null;
    this.endLine = null;
  }

  async selectGuide(
    id: string,
    options?: { preservePractice?: boolean; preserveAnchor?: boolean; force?: boolean }
  ) {
    const preservePractice = options?.preservePractice ?? false;
    const preserveAnchor = options?.preserveAnchor ?? false;
    const force = options?.force ?? false;

    const guideChanged = this.selectedGuideId !== id;
    if (guideChanged && !force && !preservePractice && this.editor.isGuideDraftDirty) {
      this.editor.runWithUnsavedGuard(`switch to "${id}"`, async () => {
        await this.selectGuide(id, { ...options, force: true });
      });
      return;
    }
    if (guideChanged) {
      this.editor.clearDraft();
    }

    this.selectedGuideId = id;
    if (!preserveAnchor) {
      this.startLine = null;
      this.endLine = null;
    }
    if (this.layout.isCompactViewport && !preservePractice) {
      this.layout.leftPaneOpen = false;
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
      const detail = await GetGuide(this.graphDir, id);
      this.applySelectedGuideDetail(detail);
      this.quizItems = await GetQuizItems(this.graphDir, id);
      this.learningPath = await GetLearningPath(this.graphDir, id);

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
      this.editor.pendingUnsavedGuard ||
      this.editor.isGuideEditing ||
      this.curriculum.showNewCurriculumModal ||
      this.curriculum.lifecycleModal ||
      this.curriculum.pendingUnsavedGuard ||
      this.curriculum.isEditing ||
      !this.graph
    ) {
      return false;
    }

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
          this.practice.prevPracticeCard();
        }
      });
    }

    return false;
  }
}

export const studio = new StudioState();
