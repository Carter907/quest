import { action, computed, makeObservable, observable } from 'mobx';
import {
  PANEL_WIDTH_CONFIGS,
  RESIZABLE_PANEL_IDS,
  clampDragPanelWidth,
  createDefaultPanelWidths,
  getEffectiveViewportWidth,
  parseStoredPanelWidth,
  resolveWorkspacePanelWidths,
  type ResizablePanelId
} from './panelWidths';
import { PREF_KEYS, readStorage, writeStorage } from '../storage';
import type { CurriculumInspectorTab, GraphCenterView, RightTab, ThemeMode } from './types';

export interface LayoutStoreHost {
  readonly storageNamespace: string;
  readonly selectedGuideId: string;
  /**
   * Start with both graph panels closed, then restore the ones the user opened. When unset, both
   * open on load and whenever the window grows past the compact width.
   */
  readonly rememberGraphPanes?: boolean;
  isQuizRunning(): boolean;
  onGraphCenterViewChange(): void;
}

export class LayoutStore<TRightTab extends string = RightTab> {
  private readonly host: LayoutStoreHost;

  viewportWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280;
  isCompactViewport: boolean = false;
  panelWidths: Record<ResizablePanelId, number> = createDefaultPanelWidths();
  theme: ThemeMode = 'dark';
  zoomLevel: number = 100;

  graphCenterView: GraphCenterView = 'reader';
  metroMapGraphKey: string = '';
  metroMapTransform: { x: number; y: number; scale: number } | null = null;
  metroMapEnabledScopes: string[] | null = null;
  metroMapExpandedStationIds: string[] = [];
  metroMapExpandAll: boolean = false;
  metroMapLocalMode: boolean = true;
  metroMapLastSelectedGuideId: string | null = null;

  /** The line of the guide at the top of the page. Null while no guide is showing. */
  readerLine: number | null = null;
  /** A line that the guide should scroll to. The guide clears it once it does. */
  readerJumpLine: number | null = null;

  leftPaneOpen: boolean = true;
  rightPaneOpen: boolean = true;
  quizSidebarOpen: boolean = true;
  curriculumSidebarOpen: boolean = true;
  curriculumInspectorOpen: boolean = true;
  activeRightTab: TRightTab = 'inspector' as TRightTab;
  activeCurriculumTab: CurriculumInspectorTab = 'overview';

  guideSidebarViewMode: 'flat' | 'tree' = 'tree';
  guideSidebarCollapsedByWorkspace: Record<string, string[]> = {};

  constructor(host: LayoutStoreHost) {
    this.host = host;
    makeObservable(this, {
      viewportWidth: observable,
      isCompactViewport: observable,
      panelWidths: observable,
      theme: observable,
      zoomLevel: observable,
      graphCenterView: observable,
      metroMapGraphKey: observable,
      metroMapTransform: observable,
      metroMapEnabledScopes: observable,
      metroMapExpandedStationIds: observable,
      metroMapExpandAll: observable,
      metroMapLocalMode: observable,
      metroMapLastSelectedGuideId: observable,
      readerLine: observable,
      readerJumpLine: observable,
      leftPaneOpen: observable,
      rightPaneOpen: observable,
      quizSidebarOpen: observable,
      curriculumSidebarOpen: observable,
      curriculumInspectorOpen: observable,
      activeRightTab: observable,
      activeCurriculumTab: observable,
      guideSidebarViewMode: observable,
      guideSidebarCollapsedByWorkspace: observable,
      effectiveViewportWidth: computed,
      graphPanelWidths: computed,
      curriculumPanelWidths: computed,
      quizSidebarWidth: computed,
      guideSidebarCollapsedFolders: computed,
      initViewportAndPrefs: action.bound,
      initPanelWidths: action.bound,
      setPanelWidth: action.bound,
      resetPanelWidth: action.bound,
      setViewportWidth: action.bound,
      setLeftPaneOpen: action.bound,
      setRightPaneOpen: action.bound,
      toggleLeftPane: action.bound,
      toggleRightPane: action.bound,
      toggleQuizSidebar: action.bound,
      toggleCurriculumSidebar: action.bound,
      toggleCurriculumInspector: action.bound,
      closeMobileDrawers: action.bound,
      setGuideSidebarViewMode: action.bound,
      toggleGuideSidebarFolder: action.bound,
      setGuideSidebarCollapsedFolders: action.bound,
      initZoom: action.bound,
      zoomIn: action.bound,
      zoomOut: action.bound,
      resetZoom: action.bound,
      applyZoom: action.bound,
      initTheme: action.bound,
      applyTheme: action.bound,
      setTheme: action.bound,
      toggleTheme: action.bound,
      setGraphCenterView: action.bound,
      setReaderLine: action.bound,
      jumpToReaderLine: action.bound,
      takeReaderJump: action.bound,
      setActiveRightTab: action.bound,
      resetMetroMapState: action.bound
    });
  }

  setActiveRightTab(tab: TRightTab) {
    this.activeRightTab = tab;
  }

  initViewportAndPrefs() {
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
      } else {
        this.restoreGraphPanes();
      }
    }
    this.initTheme();
    this.initZoom();
    this.initPanelWidths();
    this.initGuideSidebarPrefs();
  }

  // --- Viewport & Drawer Management ---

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
    } else if (panelId === 'curriculumLeft') {
      oppositeOpenWidth = this.curriculumInspectorOpen ? this.curriculumPanelWidths.rightWidth : 0;
    } else if (panelId === 'curriculumRight') {
      oppositeOpenWidth = this.curriculumSidebarOpen ? this.curriculumPanelWidths.leftWidth : 0;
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
        this.curriculumSidebarOpen = false;
        this.curriculumInspectorOpen = false;
      } else {
        this.restoreGraphPanes();
        this.curriculumSidebarOpen = true;
        this.curriculumInspectorOpen = true;
        if (!this.host.isQuizRunning()) {
          this.quizSidebarOpen = true;
        }
      }
    }
  }

  private restoreGraphPanes() {
    if (this.host.rememberGraphPanes) {
      this.leftPaneOpen = readStorage(PREF_KEYS.graphLeftPaneOpen) === 'true';
      this.rightPaneOpen = readStorage(PREF_KEYS.graphRightPaneOpen) === 'true';
    } else {
      this.leftPaneOpen = true;
      this.rightPaneOpen = true;
    }
  }

  /** Narrow-screen drawers are temporary, so only wide-screen choices are saved. */
  private saveGraphPane(key: string, open: boolean) {
    if (this.host.rememberGraphPanes && !this.isCompactViewport) {
      writeStorage(key, String(open));
    }
  }

  /** Opens or closes the panel at the user's request. Set `leftPaneOpen` directly for automatic changes. */
  setLeftPaneOpen(open: boolean) {
    this.leftPaneOpen = open;
    if (open && this.isCompactViewport) {
      this.rightPaneOpen = false;
    }
    this.saveGraphPane(PREF_KEYS.graphLeftPaneOpen, open);
  }

  /** Opens or closes the panel at the user's request. Set `rightPaneOpen` directly for automatic changes. */
  setRightPaneOpen(open: boolean) {
    this.rightPaneOpen = open;
    if (open && this.isCompactViewport) {
      this.leftPaneOpen = false;
    }
    this.saveGraphPane(PREF_KEYS.graphRightPaneOpen, open);
  }

  toggleLeftPane() {
    this.setLeftPaneOpen(!this.leftPaneOpen);
  }

  toggleRightPane() {
    this.setRightPaneOpen(!this.rightPaneOpen);
  }

  toggleQuizSidebar() {
    if (this.host.isQuizRunning()) return;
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

  // --- Guide Sidebar Tree Preferences ---

  private initGuideSidebarPrefs() {
    const savedMode = readStorage(PREF_KEYS.guideSidebarViewMode);
    if (savedMode === 'flat' || savedMode === 'tree') {
      this.guideSidebarViewMode = savedMode;
    }
    const rawCollapsed = readStorage(PREF_KEYS.guideSidebarCollapsed);
    if (rawCollapsed) {
      try {
        const parsed = JSON.parse(rawCollapsed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const clean: Record<string, string[]> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (Array.isArray(v)) {
              clean[k] = v.filter((item): item is string => typeof item === 'string');
            }
          }
          this.guideSidebarCollapsedByWorkspace = clean;
        }
      } catch {
        // ignore corrupted storage
      }
    }
  }

  private persistGuideSidebarCollapsed() {
    writeStorage(
      PREF_KEYS.guideSidebarCollapsed,
      JSON.stringify(this.guideSidebarCollapsedByWorkspace)
    );
  }

  setGuideSidebarViewMode(mode: 'flat' | 'tree') {
    if (this.guideSidebarViewMode === mode) return;
    this.guideSidebarViewMode = mode;
    writeStorage(PREF_KEYS.guideSidebarViewMode, mode);
  }

  get guideSidebarCollapsedFolders(): Set<string> {
    const key = this.host.storageNamespace;
    return new Set(this.guideSidebarCollapsedByWorkspace[key] || []);
  }

  toggleGuideSidebarFolder(path: string) {
    const key = this.host.storageNamespace;
    const current = new Set(this.guideSidebarCollapsedByWorkspace[key] || []);
    if (current.has(path)) {
      current.delete(path);
    } else {
      current.add(path);
    }
    this.guideSidebarCollapsedByWorkspace = {
      ...this.guideSidebarCollapsedByWorkspace,
      [key]: Array.from(current)
    };
    this.persistGuideSidebarCollapsed();
  }

  setGuideSidebarCollapsedFolders(paths: string[]) {
    const key = this.host.storageNamespace;
    this.guideSidebarCollapsedByWorkspace = {
      ...this.guideSidebarCollapsedByWorkspace,
      [key]: Array.from(new Set(paths))
    };
    this.persistGuideSidebarCollapsed();
  }

  // --- Zoom & Theme ---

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

  // --- Graph Center View & Metro Map ---

  setGraphCenterView(view: GraphCenterView) {
    if (this.graphCenterView === view) return;
    this.graphCenterView = view;
    this.host.onGraphCenterViewChange();
  }

  // --- Place in the Guide ---

  setReaderLine(line: number | null) {
    this.readerLine = line;
  }

  /** Scrolls the guide to a line, opening the guide first if the map is showing. */
  jumpToReaderLine(line: number) {
    this.readerJumpLine = line;
    this.setGraphCenterView('reader');
  }

  /** Returns the line to scroll to, if any, and clears it. */
  takeReaderJump(): number | null {
    const line = this.readerJumpLine;
    this.readerJumpLine = null;
    return line;
  }

  resetMetroMapState(graphKey: string) {
    this.metroMapGraphKey = graphKey;
    this.metroMapTransform = null;
    this.metroMapEnabledScopes = null;
    this.metroMapExpandedStationIds = [];
    this.metroMapExpandAll = false;
    this.metroMapLocalMode = true;
    this.metroMapLastSelectedGuideId = this.host.selectedGuideId || null;
  }
}
