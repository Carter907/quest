import { configure, makeAutoObservable, runInAction } from 'mobx';
import {
  parseMarkdownBlocksWithLines,
  type RenderedGuideBlock
} from './markdown';
import {
  LoadGraph,
  GetGuide,
  GetLearningPath,
  GetPracticeDeck,
  GetQuizItems,
  SaveQuizItem,
  DeleteQuizItem,
  SelectGraphDirectory,
  GetRecentGraphs,
  GetPracticeHistory,
  RecordPracticeAttempt,
  ListStandaloneQuizzes,
  GetStandaloneQuiz,
  GetQuizPracticeHistory,
  RecordQuizAttempt,
  ListCurriculums,
  GetCurriculum,
  SetCurriculumCheck,
  OpenWorkspaceMaterial,
  OpenExternalURL
} from '../wailsjs/go/main/App.js';
import { quiz, type curriculum, type graph, type practice, type quizzes } from '../wailsjs/go/models';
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
  type BuilderNotice,
  defaultChoices,
  defaultTrueFalseChoices,
  defaultNumericSpec,
  defaultMathSpec,
  defaultSpellingSpec,
  defaultBlank,
  getQuizRecordKey
} from './stores/types';
import { SessionRunner } from './stores/sessionRunner';
import { buildQuizItemPayload } from './stores/builderHelpers';
import type { NumericSpecLike } from './stores/numericGrading';
import { getExpectedMathAnswers, type MathSpecLike } from './stores/mathGrading';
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
  EditableBlank,
  EditablePair,
  BuilderNotice
};
export type { ResizablePanelId };

const PREF_KEYS = {
  practiceFilter: 'qst_studio_practice_filter',
  practiceShuffled: 'qst_studio_practice_shuffled',
  practiceAnchorTiming: 'qst_studio_practice_anchor_timing',
  quizFilter: 'qst_studio_quiz_filter',
  quizShuffled: 'qst_studio_quiz_shuffled',
  theme: 'qst_studio_theme'
} as const;

function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeStorage(key: string, value: string) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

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

function numericSpecToEditable(spec?: NumericSpecLike | null): EditableNumericSpec {
  if (!spec) return defaultNumericSpec();
  const isRange = typeof spec.min === 'number' || typeof spec.max === 'number';
  return {
    mode: isRange ? 'range' : 'value',
    value: typeof spec.value === 'number' ? String(spec.value) : '',
    tolerance: typeof spec.tolerance === 'number' ? String(spec.tolerance) : '',
    toleranceType: (spec.tolerance_type || '').toLowerCase() === 'percent' ? 'percent' : 'absolute',
    min: typeof spec.min === 'number' ? String(spec.min) : '',
    max: typeof spec.max === 'number' ? String(spec.max) : '',
    unit: spec.unit || '',
    displayAnswer: spec.display_answer || ''
  };
}

function mathSpecToEditable(spec?: MathSpecLike | null): EditableMathSpec {
  if (!spec) return defaultMathSpec();
  const answers = getExpectedMathAnswers(spec);
  return {
    answers: answers.length > 0 ? answers : [''],
    gradingMode: (spec.grading_mode || '').toLowerCase() === 'exact' ? 'exact' : 'equivalent',
    variables: Array.isArray(spec.variables) ? spec.variables.join(', ') : ''
  };
}

function spellingSpecToEditable(spec?: quiz.SpellingSpecDTO | null): EditableSpellingSpec {
  if (!spec) return defaultSpellingSpec();
  return {
    answer: spec.answer || '',
    acceptedAnswers: Array.isArray(spec.accepted_answers) ? [...spec.accepted_answers] : [],
    mask: spec.mask || '',
    revealRatio: typeof spec.reveal_ratio === 'number' ? String(spec.reveal_ratio) : '',
    caseSensitive: Boolean(spec.case_sensitive)
  };
}

export interface WorkspaceChangeFlags {
  graph?: boolean;
  items?: boolean;
  quizzes?: boolean;
  curriculums?: boolean;
}

class StudioState {
  private refreshInFlight = false;
  private pendingRefresh: WorkspaceChangeFlags | null = null;
  private initPromise: Promise<void> | null = null;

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
  rightPaneOpen: boolean = true;
  quizSidebarOpen: boolean = true;
  curriculumSidebarOpen: boolean = true;
  curriculumInspectorOpen: boolean = true;
  activeRightTab: RightTab = 'inspector';
  activeCurriculumTab: CurriculumInspectorTab = 'overview';
  statusMessage: string = 'Ready';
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

  // Question Builder Form
  editingItemId: string | null = null;
  itemTitle: string = '';
  itemPrompt: string = '';
  itemType: string = 'multiple_choice';
  builderNotice: BuilderNotice | null = null;

  // Type-Specific Builder States
  itemChoices: EditableChoice[] = defaultChoices();
  itemBlanks: EditableBlank[] = [defaultBlank('b1')];
  itemNumeric: EditableNumericSpec = defaultNumericSpec();
  itemMath: EditableMathSpec = defaultMathSpec();
  itemSpelling: EditableSpellingSpec = defaultSpellingSpec();
  itemPairs: EditablePair[] = [
    { prompt: '', target: '' },
    { prompt: '', target: '' }
  ];
  itemDistractors: string[] = [];
  itemOrderItems: string[] = ['', ''];
  itemTopLabel: string = '';
  itemBottomLabel: string = '';
  itemSolution: string = '';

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

  // Curriculums State
  curriculums: curriculum.CurriculumSummaryDTO[] = [];
  curriculumsError: string = '';
  selectedCurriculumId: string = '';
  selectedCurriculum: curriculum.CurriculumDetailDTO | null = null;
  selectedCurriculumUnitId: string = '';

  // Zoom & UI Scaling State
  zoomLevel: number = 100;

  constructor() {
    makeAutoObservable<StudioState, 'refreshInFlight' | 'pendingRefresh' | 'initPromise'>(
      this,
      {
        refreshInFlight: false,
        pendingRefresh: false,
        initPromise: false
      },
      { autoBind: true }
    );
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
        if (this.quizSession.stage !== 'running') {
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
    if (this.quizSession.stage === 'running') return;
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
    this.practiceSession.filter = parseDeckFilter(readStorage(PREF_KEYS.practiceFilter));
    this.practiceSession.shuffled = readStorage(PREF_KEYS.practiceShuffled) === 'true';
    this.practiceAnchorTiming = parseAnchorTiming(readStorage(PREF_KEYS.practiceAnchorTiming));
    this.quizSession.filter = parseDeckFilter(readStorage(PREF_KEYS.quizFilter));
    this.quizSession.shuffled = readStorage(PREF_KEYS.quizShuffled) === 'true';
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

  async handleLoadGraph(dir: string) {
    if (!dir) return;
    try {
      this.statusMessage = 'Loading graph...';
      this.graphDir = dir;
      this.graph = await LoadGraph(dir);
      this.practiceFilterScopes = [];
      this.practiceTourName = this.graph?.tours?.[0]?.name || '';
      if (this.practiceScope === 'tour' && (!this.graph?.tours || this.graph.tours.length === 0)) {
        this.practiceScope = 'guide';
      }
      await this.loadRecents();
      await this.loadPracticeHistory();
      await this.loadQuizHistory();
      this.practiceSession.resetToOverview();
      this.practicePool = [];
      this.practiceSourcePeeked = false;
      this.selectedQuizId = '';
      this.selectedQuiz = null;
      this.quizSidebarOpen = !this.isCompactViewport;
      this.quizSession.resetToOverview();
      this.selectedCurriculumId = '';
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
      await this.loadStandaloneQuizzes(true);
      await this.loadCurriculums(true);
      if (this.workspaceMode === 'curriculums' && this.curriculums.length === 0 && !this.curriculumsError) {
        this.workspaceMode = 'graph';
      }
      if (this.graph && this.graph.guides.length > 0) {
        this.practiceAnchorGuideId = this.graph.guides[0].id;
        await this.selectGuide(this.graph.guides[0].id);
        await this.refreshPracticePool();
      } else {
        this.selectedGuideId = '';
        this.selectedGuide = null;
        this.practiceAnchorGuideId = '';
        this.practicePool = [];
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
        if (this.practiceFilterScopes.length > 0) {
          this.practiceFilterScopes = this.practiceFilterScopes.filter((s) => validScopes.has(s));
        }
        const tours = updatedGraph.tours || [];
        if (this.practiceScope === 'tour' && tours.length === 0) {
          this.practiceScope = 'guide';
          this.practiceTourName = '';
        } else if (tours.length > 0 && !tours.some((t) => t.name === this.practiceTourName)) {
          this.practiceTourName = tours[0].name;
        }

        const guideStillExists = Boolean(
          this.selectedGuideId && updatedGraph.guides.some((g) => g.id === this.selectedGuideId)
        );
        if (guideStillExists) {
          this.selectedGuide = await GetGuide(this.graphDir, this.selectedGuideId);
          this.guideBodyLines = this.selectedGuide?.body ? this.selectedGuide.body.split('\n') : [];
          this.guideRenderedBlocks = parseMarkdownBlocksWithLines(this.selectedGuide?.body || '');
          this.learningPath = await GetLearningPath(this.graphDir, this.selectedGuideId);
          this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuideId);

          // Clamp active line selection if the guide became shorter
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
        } else if (updatedGraph.guides.length > 0) {
          await this.selectGuide(updatedGraph.guides[0].id, {
            preservePractice: this.practiceSession.stage === 'running'
          });
        } else {
          this.selectedGuideId = '';
          this.selectedGuide = null;
          this.guideBodyLines = [];
          this.guideRenderedBlocks = [];
          this.learningPath = [];
          this.quizItems = [];
          this.startLine = null;
          this.endLine = null;
        }

        if (this.practiceSession.stage !== 'running') {
          await this.refreshPracticePool();
        }
        updatedParts.push('graph');
      } else if (changes.items) {
        if (this.selectedGuideId) {
          this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuideId);
        }
        if (this.practiceSession.stage !== 'running') {
          await this.refreshPracticePool();
        }
        updatedParts.push('items');
      }

      if (changes.quizzes) {
        await this.refreshStandaloneQuizzesInPlace();
        updatedParts.push('quizzes');
      }

      if (changes.curriculums || changes.graph || changes.items || changes.quizzes) {
        await this.refreshCurriculumsInPlace();
        if (changes.curriculums) {
          updatedParts.push('curriculums');
        }
      }

      if (updatedParts.length > 0) {
        this.statusMessage = silent
          ? `Synced ${updatedParts.join(', ')} from disk`
          : `Reloaded workspace (${this.graph?.guides.length || 0} guides, ${this.standaloneQuizzes.length} quizzes)`;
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

  private async refreshStandaloneQuizzesInPlace() {
    if (!this.graphDir) return;
    try {
      this.standaloneQuizzesError = '';
      this.standaloneQuizzes = await ListStandaloneQuizzes(this.graphDir);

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
        this.selectedQuiz = await GetStandaloneQuiz(this.graphDir, this.selectedQuizId);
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

  async loadPracticeHistory() {
    try {
      this.practiceHistory = await GetPracticeHistory(this.graphDir);
    } catch {
      this.practiceHistory = {};
    }
  }

  async loadQuizHistory() {
    try {
      this.quizHistory = await GetQuizPracticeHistory(this.graphDir);
    } catch {
      this.quizHistory = {};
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
      void this.refreshCurriculumsInPlace();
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

  async loadStandaloneQuizzes(autoSelectFirst = false) {
    if (!this.graphDir) {
      this.standaloneQuizzes = [];
      this.standaloneQuizzesError = '';
      return;
    }
    try {
      this.standaloneQuizzesError = '';
      this.standaloneQuizzes = await ListStandaloneQuizzes(this.graphDir);
      if (this.standaloneQuizzes.length === 0) {
        this.selectedQuizId = '';
        this.selectedQuiz = null;
        this.quizSession.resetToOverview();
        return;
      }
      const stillExists = this.standaloneQuizzes.some((q) => q.id === this.selectedQuizId);
      if (stillExists) {
        await this.selectStandaloneQuiz(this.selectedQuizId);
      } else if (autoSelectFirst || this.workspaceMode === 'quizzes') {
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
      this.statusMessage = `Loaded ${this.standaloneQuizzes.length} standalone quiz${this.standaloneQuizzes.length === 1 ? '' : 'zes'}`;
    } else {
      this.statusMessage = `Quiz load error: ${this.standaloneQuizzesError}`;
    }
  }

  async selectStandaloneQuiz(quizID: string) {
    if (!this.graphDir || !quizID) return;
    try {
      this.standaloneQuizzesError = '';
      this.selectedQuizId = quizID;
      this.selectedQuiz = await GetStandaloneQuiz(this.graphDir, quizID);
      this.quizSidebarOpen = !this.isCompactViewport;
      this.quizSession.resetToOverview();
    } catch (err: any) {
      this.selectedQuiz = null;
      this.quizSession.resetToOverview();
      this.standaloneQuizzesError = `${err}`;
      this.statusMessage = `Failed to load quiz: ${err}`;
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
    this.quizSidebarOpen = !this.isCompactViewport;
  }

  finishQuizRun() {
    this.quizSession.finishRun();
    this.quizSidebarOpen = !this.isCompactViewport;
  }

  nextQuizCard() {
    this.quizSession.nextCard();
  }

  prevQuizCard() {
    this.quizSession.prevCard();
  }

  private async persistQuizAttempt(itemID: string, isCorrect: boolean) {
    try {
      await RecordQuizAttempt(this.graphDir, this.selectedQuizId, itemID, isCorrect);
      await this.loadQuizHistory();
      if (this.curriculums.length > 0) {
        void this.refreshCurriculumsInPlace();
      }
    } catch (err: any) {
      this.statusMessage = `Quiz record error: ${err}`;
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
    this.workspaceMode = 'graph';
    await this.selectGuide(guideID);
  }

  // --- Curriculums Actions ---

  get selectedCurriculumUnit(): curriculum.CurriculumUnitDTO | null {
    const units = this.selectedCurriculum?.units || [];
    if (units.length === 0) return null;
    return units.find((u) => u.id === this.selectedCurriculumUnitId) || units[0];
  }

  private syncSelectedCurriculumUnit(
    detail: curriculum.CurriculumDetailDTO | null,
    forceDefault = false
  ) {
    if (!detail || detail.units.length === 0) {
      this.selectedCurriculumUnitId = '';
      this.activeCurriculumTab = 'overview';
      return;
    }
    const hasResources =
      (detail.resources?.primary_spine?.length || 0) > 0 ||
      (detail.resources?.triage?.length || 0) > 0;
    const hasSignoff = (detail.signoff_checklist?.length || 0) > 0;
    if (this.activeCurriculumTab === 'resources' && !hasResources) {
      this.activeCurriculumTab = 'overview';
    }
    if (this.activeCurriculumTab === 'signoff' && !hasSignoff) {
      this.activeCurriculumTab = 'overview';
    }
    if (!forceDefault && detail.units.some((u) => u.id === this.selectedCurriculumUnitId)) {
      return;
    }
    const firstIncomplete = detail.units.find(
      (u) => u.progress.total === 0 || u.progress.completed < u.progress.total
    );
    this.selectedCurriculumUnitId = firstIncomplete?.id || detail.units[0].id;
  }

  selectCurriculumUnit(unitId: string) {
    if (!unitId) return;
    this.selectedCurriculumUnitId = unitId;
    if (this.isCompactViewport) {
      this.curriculumSidebarOpen = false;
    }
  }

  jumpToNextIncompleteUnit() {
    const units = this.selectedCurriculum?.units || [];
    if (units.length === 0) return;
    const firstIncomplete = units.find(
      (u) => u.progress.total === 0 || u.progress.completed < u.progress.total
    );
    this.selectedCurriculumUnitId = firstIncomplete?.id || units[0].id;
    if (this.isCompactViewport) {
      this.curriculumInspectorOpen = false;
      this.curriculumSidebarOpen = false;
    }
  }

  async loadCurriculums(autoSelectFirst = false) {
    if (!this.graphDir) {
      this.curriculums = [];
      this.curriculumsError = '';
      this.selectedCurriculumId = '';
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
      return;
    }
    try {
      this.curriculumsError = '';
      this.curriculums = await ListCurriculums(this.graphDir);
      this.curriculumSidebarOpen = !this.isCompactViewport;
      this.curriculumInspectorOpen = !this.isCompactViewport;
      if (this.curriculums.length === 0) {
        this.selectedCurriculumId = '';
        this.selectedCurriculum = null;
        this.selectedCurriculumUnitId = '';
        return;
      }
      const stillExists = this.curriculums.some((c) => c.id === this.selectedCurriculumId);
      if (stillExists) {
        await this.selectCurriculum(this.selectedCurriculumId);
      } else if (autoSelectFirst || this.workspaceMode === 'curriculums') {
        await this.selectCurriculum(this.curriculums[0].id);
      }
    } catch (err: any) {
      this.curriculums = [];
      this.curriculumsError = `${err}`;
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
    }
  }

  private async refreshCurriculumsInPlace() {
    if (!this.graphDir) return;
    try {
      this.curriculumsError = '';
      const list = await ListCurriculums(this.graphDir);
      this.curriculums = list;
      if (list.length === 0) {
        this.selectedCurriculumId = '';
        this.selectedCurriculum = null;
        this.selectedCurriculumUnitId = '';
        if (this.workspaceMode === 'curriculums') {
          this.workspaceMode = 'graph';
        }
        return;
      }
      const stillExists = list.some((c) => c.id === this.selectedCurriculumId);
      const targetId = stillExists ? this.selectedCurriculumId : list[0].id;
      const trackChanged = targetId !== this.selectedCurriculumId;
      this.selectedCurriculumId = targetId;
      this.selectedCurriculum = await GetCurriculum(this.graphDir, targetId);
      this.syncSelectedCurriculumUnit(this.selectedCurriculum, trackChanged);
    } catch (err: any) {
      this.curriculumsError = `${err}`;
    }
  }

  async reloadCurriculums() {
    await this.refreshCurriculumsInPlace();
    if (!this.curriculumsError) {
      this.statusMessage = `Loaded ${this.curriculums.length} curriculum${this.curriculums.length === 1 ? '' : 's'}`;
    } else {
      this.statusMessage = `Curriculum load error: ${this.curriculumsError}`;
    }
  }

  async selectCurriculum(curriculumID: string) {
    if (!this.graphDir || !curriculumID) return;
    const trackChanged = this.selectedCurriculumId !== curriculumID;
    try {
      this.curriculumsError = '';
      this.selectedCurriculumId = curriculumID;
      this.selectedCurriculum = await GetCurriculum(this.graphDir, curriculumID);
      this.syncSelectedCurriculumUnit(this.selectedCurriculum, trackChanged);
    } catch (err: any) {
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
      this.curriculumsError = `${err}`;
      this.statusMessage = `Failed to load curriculum: ${err}`;
    }
  }

  async toggleCurriculumCheck(checkKey: string, completed: boolean) {
    if (!this.graphDir || !checkKey) return;
    try {
      await SetCurriculumCheck(this.graphDir, checkKey, completed);
      await this.refreshCurriculumsInPlace();
    } catch (err: any) {
      this.statusMessage = `Curriculum check error: ${err}`;
    }
  }

  async openCurriculumGuide(guideID: string) {
    if (!guideID) return;
    this.setWorkspaceMode('graph');
    await this.selectGuide(guideID);
  }

  async openCurriculumQuiz(quizID: string) {
    if (!quizID) return;
    this.setWorkspaceMode('quizzes');
    await this.selectStandaloneQuiz(quizID);
  }

  async openCurriculumMaterial(relPath: string) {
    if (!this.graphDir || !relPath) return;
    try {
      await OpenWorkspaceMaterial(this.graphDir, relPath);
      this.statusMessage = `Opened ${relPath}`;
    } catch (err: any) {
      this.statusMessage = `Failed to open material: ${err}`;
    }
  }

  async openExternalLink(rawURL: string) {
    if (!rawURL) return;
    try {
      await OpenExternalURL(rawURL);
    } catch {
      if (typeof window !== 'undefined') {
        window.open(rawURL, '_blank', 'noopener,noreferrer');
      }
    }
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

  async selectGuide(id: string, options?: { preservePractice?: boolean; preserveAnchor?: boolean }) {
    const preservePractice = options?.preservePractice ?? false;
    const preserveAnchor = options?.preserveAnchor ?? false;

    const guideChanged = this.selectedGuideId !== id;
    this.selectedGuideId = id;
    if (!preserveAnchor) {
      this.startLine = null;
      this.endLine = null;
    }
    if (this.isCompactViewport && !preservePractice) {
      this.leftPaneOpen = false;
    }
    const practiceRunning = this.practiceSession.stage === 'running';
    if (!preservePractice) {
      if (!practiceRunning) {
        this.practiceAnchorGuideId = id;
      }
      if (guideChanged) {
        this.resetBuilderForm(true);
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
        this.practiceScope !== 'graph' &&
        this.practiceScope !== 'tour'
      ) {
        if (this.practiceSession.stage === 'summary') {
          this.practiceSession.exitRun();
        }
        await this.refreshPracticePool();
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
    } else if (!this.practiceAnchorGuideId && this.selectedGuideId) {
      this.practiceAnchorGuideId = this.selectedGuideId;
    }

    await this.refreshPracticePool();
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
    await this.refreshPracticePool();
  }

  async refreshPracticePool() {
    const scope = this.practiceScope;
    if (scope === 'tour') {
      const tours = this.graph?.tours || [];
      if (!tours.some((t) => t.name === this.practiceTourName)) {
        this.practiceTourName = tours[0]?.name || '';
      }
    }

    const anchor = this.practiceAnchorGuideId || this.selectedGuideId;
    if (scope !== 'graph' && scope !== 'tour' && anchor) {
      this.practiceAnchorGuideId = anchor;
    }

    if (scope === 'guide' && anchor === this.selectedGuideId && this.practiceFilterScopes.length === 0) {
      this.practicePool = [...this.quizItems];
    } else if (
      this.graphDir &&
      (scope === 'graph' || (scope === 'tour' && !!this.practiceTourName) || !!anchor)
    ) {
      try {
        this.practicePool = await GetPracticeDeck(
          this.graphDir,
          quiz.PracticeDeckOptions.createFrom({
            scope,
            anchor_guide_id: anchor || '',
            tour_name: this.practiceTourName || '',
            filter_scopes: [...this.practiceFilterScopes]
          })
        );
      } catch (err: any) {
        this.statusMessage = `Practice deck error: ${err}`;
        this.practicePool =
          scope === 'guide' && this.practiceFilterScopes.length === 0 ? [...this.quizItems] : [];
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
      this.selectedGuideId
    ) {
      this.practiceAnchorGuideId = this.selectedGuideId;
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
      // Clear any previous card's highlight to prevent spoilers until graded or peeked
      this.startLine = null;
      this.endLine = null;
      return;
    }

    // Ensure GuideViewer matches the active card's guide without altering practiceAnchorGuideId
    if (current.guide_id && current.guide_id !== this.selectedGuideId) {
      await this.selectGuide(current.guide_id, { preservePractice: true, preserveAnchor: true });
    }

    if (current.segment) {
      this.applySegmentRange(current.segment);
    } else {
      this.startLine = null;
      this.endLine = null;
    }
  }

  async peekPracticeSource() {
    this.practiceSourcePeeked = true;
    await this.syncPracticeCardAnchor(true);
  }

  async jumpToPracticeCardSource(item: quiz.QuizItemDTO) {
    if (!item) return;
    this.workspaceMode = 'graph';
    if (item.guide_id && item.guide_id !== this.selectedGuideId) {
      await this.selectGuide(item.guide_id, { preservePractice: true, preserveAnchor: true });
    }
    if (item.segment) {
      this.applySegmentRange(item.segment);
    } else {
      this.startLine = null;
      this.endLine = null;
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

  private async persistPracticeAttempt(itemID: string, guideID: string, isCorrect: boolean) {
    try {
      await RecordPracticeAttempt(this.graphDir, itemID, guideID, isCorrect);
      await this.loadPracticeHistory();
    } catch (err: any) {
      this.statusMessage = `Practice record error: ${err}`;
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

  // --- QUESTION AUTHORING METHODS ---

  changeItemType(newType: string) {
    this.itemType = newType;
    if (newType === 'true_false' && this.itemChoices.length !== 2) {
      this.itemChoices = defaultTrueFalseChoices();
    } else if (newType === 'multiple_choice' || newType === 'multiple_answers') {
      if (this.itemChoices.length === 0) {
        this.itemChoices = defaultChoices();
      }
    }
  }

  loadBankItemIntoBuilder(item: quiz.QuizItemDTO) {
    this.editingItemId = item.id;
    this.itemTitle = item.title || item.id;
    this.itemPrompt = item.prompt;
    const rawType = item.type || 'multiple_choice';
    this.itemType =
      rawType === 'choice'
        ? 'multiple_choice'
        : rawType === 'numeric'
          ? 'numerical'
          : rawType === 'math' || rawType === 'symbolic'
            ? 'math_expression'
            : rawType === 'vocab'
              ? 'spelling'
              : rawType;

    // Load Choices
    if (item.choices && item.choices.length > 0) {
      this.itemChoices = item.choices.map((c, idx) => ({
        id: c.id || `c${idx + 1}`,
        text: c.text,
        correct: c.correct,
        feedback: c.feedback || ''
      }));
    } else {
      this.itemChoices = this.itemType === 'true_false' ? defaultTrueFalseChoices() : defaultChoices();
    }

    // Load Blanks
    if (item.blanks && Object.keys(item.blanks).length > 0) {
      this.itemBlanks = Object.entries(item.blanks).map(([token, b]) => {
        const normalizedType =
          b.type === 'numerical'
            ? 'numeric'
            : b.type === 'math_expression' || b.type === 'symbolic'
              ? 'math'
              : ((b.type as 'text' | 'dropdown' | 'numeric' | 'math') || 'text');
        return {
          token,
          type: normalizedType,
          answers: b.answers && b.answers.length > 0 ? [...b.answers] : [''],
          options: b.options && b.options.length > 0 ? [...b.options] : ['', ''],
          correct: b.correct || '',
          numeric: numericSpecToEditable(b),
          math: mathSpecToEditable(b)
        };
      });
    } else {
      this.itemBlanks = [defaultBlank('b1')];
    }

    // Load Numerical, Math & Spelling Specs
    this.itemNumeric = numericSpecToEditable(item.numeric);
    this.itemMath = mathSpecToEditable(item.math);
    this.itemSpelling = spellingSpecToEditable(item.spelling);

    // Load Pairs & Distractors
    if (item.pairs && item.pairs.length > 0) {
      this.itemPairs = item.pairs.map((p) => ({ prompt: p.prompt, target: p.target }));
    } else {
      this.itemPairs = [
        { prompt: '', target: '' },
        { prompt: '', target: '' }
      ];
    }
    this.itemDistractors = item.distractors ? [...item.distractors] : [];

    // Load Ordering Items
    if (item.items && item.items.length > 0) {
      this.itemOrderItems = [...item.items];
    } else {
      this.itemOrderItems = ['', ''];
    }
    this.itemTopLabel = item.top_label || '';
    this.itemBottomLabel = item.bottom_label || '';

    // Load Essay Solution
    this.itemSolution = item.solution || '';

    this.builderNotice = null;
    this.applySegmentRange(item.segment);
    this.activeRightTab = 'questions';
    this.rightPaneOpen = true;
    if (this.isCompactViewport) {
      this.leftPaneOpen = false;
    }
    this.statusMessage = `Editing ${this.itemType} question ${item.id}`;
  }

  resetBuilderForm(silent = false) {
    this.editingItemId = null;
    this.itemTitle = '';
    this.itemPrompt = '';
    this.itemChoices = this.itemType === 'true_false' ? defaultTrueFalseChoices() : defaultChoices();
    this.itemBlanks = [defaultBlank('b1')];
    this.itemNumeric = defaultNumericSpec();
    this.itemMath = defaultMathSpec();
    this.itemSpelling = defaultSpellingSpec();
    this.itemPairs = [
      { prompt: '', target: '' },
      { prompt: '', target: '' }
    ];
    this.itemDistractors = [];
    this.itemOrderItems = ['', ''];
    this.itemTopLabel = '';
    this.itemBottomLabel = '';
    this.itemSolution = '';
    this.builderNotice = null;
    if (!silent) {
      this.statusMessage = 'Cleared builder for new question draft';
    }
  }

  // Choices Management
  private reindexChoices(choices: EditableChoice[]): EditableChoice[] {
    const hasCorrect = choices.some((c) => c.correct);
    return choices.map((c, idx) => ({
      ...c,
      id: `c${idx + 1}`,
      correct: hasCorrect ? c.correct : idx === 0
    }));
  }

  addChoice() {
    this.itemChoices = this.reindexChoices([
      ...this.itemChoices,
      { id: '', text: '', correct: false, feedback: '' }
    ]);
  }

  removeChoice(index: number) {
    if (this.itemChoices.length > 2) {
      const filtered = this.itemChoices.filter((_, i) => i !== index);
      this.itemChoices = this.reindexChoices(filtered);
    }
  }

  setCorrectChoice(index: number) {
    this.itemChoices = this.itemChoices.map((c, i) => ({
      ...c,
      correct: i === index
    }));
  }

  toggleMultipleAnswerCorrect(index: number) {
    this.itemChoices = this.itemChoices.map((c, i) => ({
      ...c,
      correct: i === index ? !c.correct : c.correct
    }));
  }

  // Blanks Management
  addBlank() {
    const nextNum = this.itemBlanks.length + 1;
    this.itemBlanks = [...this.itemBlanks, defaultBlank(`b${nextNum}`)];
  }

  removeBlank(index: number) {
    if (this.itemBlanks.length > 1) {
      this.itemBlanks = this.itemBlanks.filter((_, i) => i !== index);
    }
  }

  addBlankAnswer(blankIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex) {
        return { ...b, answers: [...b.answers, ''] };
      }
      return b;
    });
  }

  removeBlankAnswer(blankIndex: number, ansIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex && b.answers.length > 1) {
        return { ...b, answers: b.answers.filter((_, j) => j !== ansIndex) };
      }
      return b;
    });
  }

  addBlankOption(blankIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex) {
        return { ...b, options: [...b.options, ''] };
      }
      return b;
    });
  }

  removeBlankOption(blankIndex: number, optIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex && b.options.length > 1) {
        return { ...b, options: b.options.filter((_, j) => j !== optIndex) };
      }
      return b;
    });
  }

  // Matching Pairs Management
  addMatchingPair() {
    this.itemPairs = [...this.itemPairs, { prompt: '', target: '' }];
  }

  removeMatchingPair(index: number) {
    if (this.itemPairs.length > 2) {
      this.itemPairs = this.itemPairs.filter((_, i) => i !== index);
    }
  }

  addDistractor() {
    this.itemDistractors = [...this.itemDistractors, ''];
  }

  removeDistractor(index: number) {
    this.itemDistractors = this.itemDistractors.filter((_, i) => i !== index);
  }

  // Ordering Items Management
  addOrderItem() {
    this.itemOrderItems = [...this.itemOrderItems, ''];
  }

  removeOrderItem(index: number) {
    if (this.itemOrderItems.length > 2) {
      this.itemOrderItems = this.itemOrderItems.filter((_, i) => i !== index);
    }
  }

  moveOrderItem(index: number, direction: 'up' | 'down') {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= this.itemOrderItems.length) return;
    const updated = [...this.itemOrderItems];
    const temp = updated[index];
    updated[index] = updated[target];
    updated[target] = temp;
    this.itemOrderItems = updated;
  }

  reorderOrderItems(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.itemOrderItems.length ||
      toIndex >= this.itemOrderItems.length
    ) {
      return;
    }
    const updated = [...this.itemOrderItems];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    this.itemOrderItems = updated;
  }

  async saveItem() {
    if (!this.selectedGuide) return;

    const built = buildQuizItemPayload(this.selectedGuide, this.getActiveSegment(), {
      editingItemId: this.editingItemId,
      itemTitle: this.itemTitle,
      itemPrompt: this.itemPrompt,
      itemType: this.itemType,
      itemChoices: this.itemChoices,
      itemBlanks: this.itemBlanks,
      itemNumeric: this.itemNumeric,
      itemMath: this.itemMath,
      itemSpelling: this.itemSpelling,
      itemPairs: this.itemPairs,
      itemDistractors: this.itemDistractors,
      itemOrderItems: this.itemOrderItems,
      itemTopLabel: this.itemTopLabel,
      itemBottomLabel: this.itemBottomLabel,
      itemSolution: this.itemSolution
    });

    if (!built.ok) {
      this.statusMessage = built.error;
      this.builderNotice = { type: 'error', text: built.error };
      return;
    }

    const newItem = built.item;
    try {
      await SaveQuizItem(this.graphDir, newItem);
      this.editingItemId = newItem.id;
      this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuide.id);
      if (this.practiceSession.stage !== 'running') {
        await this.refreshPracticePool();
      }
      const msg = `Saved ${newItem.type} question (${newItem.id}) to items.yaml`;
      this.statusMessage = msg;
      this.builderNotice = { type: 'success', text: msg };
    } catch (err: any) {
      const msg = `Save failed: ${err}`;
      this.statusMessage = msg;
      this.builderNotice = { type: 'error', text: msg };
    }
  }

  async deleteBankItem(itemId: string) {
    if (!this.selectedGuide || !itemId) return;
    try {
      await DeleteQuizItem(this.graphDir, itemId);
      if (this.editingItemId === itemId) {
        this.resetBuilderForm(true);
      }
      this.quizItems = await GetQuizItems(this.graphDir, this.selectedGuide.id);
      if (this.practiceSession.stage !== 'running') {
        await this.refreshPracticePool();
      }
      this.statusMessage = `Deleted ${itemId} from items.yaml`;
    } catch (err: any) {
      this.statusMessage = `Delete failed: ${err}`;
    }
  }
}

export const studio = new StudioState();
