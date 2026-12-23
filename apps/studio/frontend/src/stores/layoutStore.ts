import { makeAutoObservable } from 'mobx';
import { WindowSetDarkTheme, WindowSetLightTheme } from '../../wailsjs/runtime/runtime.js';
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
import { PREF_KEYS, readStorage, writeStorage } from './storage';
import type { CurriculumInspectorTab, RightTab, ThemeMode } from './types';

export interface ToastItem {
  id: number;
  message: string;
  detail?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface LayoutStoreHost {
  readonly graphDir: string;
  isQuizRunning(): boolean;
}

export class LayoutStore {
  private readonly host: LayoutStoreHost;
  private nextToastId = 1;
  private toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

  viewportWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1440;
  isCompactViewport: boolean = false;
  panelWidths: Record<ResizablePanelId, number> = createDefaultPanelWidths();
  theme: ThemeMode = 'dark';
  zoomLevel: number = 100;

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

  toasts: ToastItem[] = [];

  constructor(host: LayoutStoreHost) {
    this.host = host;
    makeAutoObservable<LayoutStore, 'host' | 'nextToastId' | 'toastTimers'>(
      this,
      {
        host: false,
        nextToastId: false,
        toastTimers: false
      },
      { autoBind: true }
    );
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
      }
    }
    this.initTheme();
    this.initZoom();
    for (const panelId of RESIZABLE_PANEL_IDS) {
      const cfg = PANEL_WIDTH_CONFIGS[panelId];
      this.panelWidths[panelId] = parseStoredPanelWidth(panelId, readStorage(cfg.storageKey));
    }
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
        if (!this.host.isQuizRunning()) {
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

  // --- Guide Sidebar View & Folder State ---

  get guideSidebarCollapsedFolders(): Set<string> {
    const key = this.host.graphDir || '';
    return new Set(this.guideSidebarCollapsedByWorkspace[key] || []);
  }

  setGuideSidebarViewMode(mode: 'flat' | 'tree') {
    this.guideSidebarViewMode = mode;
  }

  toggleGuideSidebarFolder(path: string) {
    const key = this.host.graphDir || '';
    const next = new Set(this.guideSidebarCollapsedByWorkspace[key] || []);
    if (next.has(path)) {
      next.delete(path);
    } else {
      next.add(path);
    }
    this.guideSidebarCollapsedByWorkspace[key] = Array.from(next);
  }

  setGuideSidebarCollapsedFolders(paths: Iterable<string>) {
    const key = this.host.graphDir || '';
    this.guideSidebarCollapsedByWorkspace[key] = Array.from(new Set(paths));
  }

  expandGuideSidebarFolder(path: string, includeAncestors = false) {
    if (!path) return;
    const key = this.host.graphDir || '';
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

  // --- Metro Map Persisted View State ---

  resetMetroMapState(graphKey: string) {
    this.metroMapGraphKey = graphKey;
    this.metroMapLocalMode = true;
    this.metroMapEnabledScopes = null;
    this.metroMapExpandedStationIds = [];
    this.metroMapExpandAll = false;
    this.metroMapTransform = null;
    this.metroMapLastSelectedGuideId = null;
  }

  // --- Theme & Zoom ---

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

  // --- Toast Notifications ---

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
}
