export type ResizablePanelId =
  | 'graphLeft'
  | 'graphRight'
  | 'curriculumLeft'
  | 'curriculumRight'
  | 'quizLeft';

export interface PanelWidthConfig {
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
  storageKey: string;
}

export const MIN_CENTER_PANE_WIDTH = 320;

export const PANEL_WIDTH_CONFIGS: Record<ResizablePanelId, PanelWidthConfig> = {
  graphLeft: {
    defaultWidth: 220,
    minWidth: 180,
    maxWidth: 480,
    storageKey: 'qst_studio_panel_width_graph_left'
  },
  graphRight: {
    defaultWidth: 320,
    minWidth: 260,
    maxWidth: 700,
    storageKey: 'qst_studio_panel_width_graph_right'
  },
  curriculumLeft: {
    defaultWidth: 260,
    minWidth: 180,
    maxWidth: 480,
    storageKey: 'qst_studio_panel_width_curriculum_left'
  },
  curriculumRight: {
    defaultWidth: 320,
    minWidth: 260,
    maxWidth: 700,
    storageKey: 'qst_studio_panel_width_curriculum_right'
  },
  quizLeft: {
    defaultWidth: 260,
    minWidth: 180,
    maxWidth: 480,
    storageKey: 'qst_studio_panel_width_quiz_left'
  }
};

export const RESIZABLE_PANEL_IDS: ResizablePanelId[] = [
  'graphLeft',
  'graphRight',
  'curriculumLeft',
  'curriculumRight',
  'quizLeft'
];

export function createDefaultPanelWidths(): Record<ResizablePanelId, number> {
  return {
    graphLeft: PANEL_WIDTH_CONFIGS.graphLeft.defaultWidth,
    graphRight: PANEL_WIDTH_CONFIGS.graphRight.defaultWidth,
    curriculumLeft: PANEL_WIDTH_CONFIGS.curriculumLeft.defaultWidth,
    curriculumRight: PANEL_WIDTH_CONFIGS.curriculumRight.defaultWidth,
    quizLeft: PANEL_WIDTH_CONFIGS.quizLeft.defaultWidth
  };
}

export function clampPanelWidth(panelId: ResizablePanelId, width: number): number {
  const cfg = PANEL_WIDTH_CONFIGS[panelId];
  if (!Number.isFinite(width)) {
    return cfg.defaultWidth;
  }
  return Math.round(Math.max(cfg.minWidth, Math.min(cfg.maxWidth, width)));
}

export function parseStoredPanelWidth(panelId: ResizablePanelId, raw: string | null): number {
  const cfg = PANEL_WIDTH_CONFIGS[panelId];
  if (!raw) return cfg.defaultWidth;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return cfg.defaultWidth;
  return clampPanelWidth(panelId, parsed);
}

export function getEffectiveViewportWidth(viewportWidth: number, zoomLevel: number): number {
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) {
    return 0;
  }
  const scale = Number.isFinite(zoomLevel) && zoomLevel > 0 ? zoomLevel / 100 : 1;
  return Math.round(viewportWidth / scale);
}

export function clampDragPanelWidth(params: {
  panelId: ResizablePanelId;
  proposedWidth: number;
  availableWidth: number;
  oppositeOpenWidth: number;
  minCenterWidth?: number;
}): number {
  const {
    panelId,
    proposedWidth,
    availableWidth,
    oppositeOpenWidth,
    minCenterWidth = MIN_CENTER_PANE_WIDTH
  } = params;
  const cfg = PANEL_WIDTH_CONFIGS[panelId];
  const baseClamped = clampPanelWidth(panelId, proposedWidth);
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) {
    return baseClamped;
  }
  const safeOpposite = Math.max(0, oppositeOpenWidth);
  const maxByViewport = Math.floor(availableWidth - minCenterWidth - safeOpposite);
  const effectiveMax = Math.min(cfg.maxWidth, Math.max(cfg.minWidth, maxByViewport));
  return Math.round(Math.max(cfg.minWidth, Math.min(effectiveMax, baseClamped)));
}

export function resolveWorkspacePanelWidths(params: {
  availableWidth: number;
  leftPanel?: { id: ResizablePanelId; open: boolean; width: number };
  rightPanel?: { id: ResizablePanelId; open: boolean; width: number };
  minCenterWidth?: number;
}): { leftWidth: number; rightWidth: number } {
  const {
    availableWidth,
    leftPanel,
    rightPanel,
    minCenterWidth = MIN_CENTER_PANE_WIDTH
  } = params;

  const leftOpen = Boolean(leftPanel?.open);
  const rightOpen = Boolean(rightPanel?.open);
  let leftWidth = leftOpen && leftPanel ? clampPanelWidth(leftPanel.id, leftPanel.width) : 0;
  let rightWidth = rightOpen && rightPanel ? clampPanelWidth(rightPanel.id, rightPanel.width) : 0;

  if (!Number.isFinite(availableWidth) || availableWidth <= 0) {
    return { leftWidth, rightWidth };
  }

  const maxCombined = Math.max(0, Math.floor(availableWidth - minCenterWidth));
  const combined = leftWidth + rightWidth;
  if (combined <= maxCombined) {
    return { leftWidth, rightWidth };
  }

  if (leftOpen && !rightOpen && leftPanel) {
    const minW = PANEL_WIDTH_CONFIGS[leftPanel.id].minWidth;
    leftWidth = Math.max(Math.min(minW, maxCombined), Math.min(leftWidth, maxCombined));
    return { leftWidth, rightWidth: 0 };
  }

  if (rightOpen && !leftOpen && rightPanel) {
    const minW = PANEL_WIDTH_CONFIGS[rightPanel.id].minWidth;
    rightWidth = Math.max(Math.min(minW, maxCombined), Math.min(rightWidth, maxCombined));
    return { leftWidth: 0, rightWidth };
  }

  if (leftOpen && rightOpen && leftPanel && rightPanel) {
    const leftMin = PANEL_WIDTH_CONFIGS[leftPanel.id].minWidth;
    const rightMin = PANEL_WIDTH_CONFIGS[rightPanel.id].minWidth;
    const excess = combined - maxCombined;
    const leftSlack = Math.max(0, leftWidth - leftMin);
    const rightSlack = Math.max(0, rightWidth - rightMin);
    const totalSlack = leftSlack + rightSlack;

    if (totalSlack >= excess && totalSlack > 0) {
      const leftTrim = Math.round((excess * leftSlack) / totalSlack);
      const rightTrim = excess - leftTrim;
      leftWidth = Math.max(leftMin, leftWidth - leftTrim);
      rightWidth = Math.max(rightMin, rightWidth - rightTrim);
    } else {
      leftWidth = leftMin;
      rightWidth = rightMin;
      const minCombined = leftMin + rightMin;
      if (minCombined > maxCombined && minCombined > 0) {
        leftWidth = Math.floor((maxCombined * leftMin) / minCombined);
        rightWidth = Math.max(0, maxCombined - leftWidth);
      }
    }
  }

  return { leftWidth, rightWidth };
}
