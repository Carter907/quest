import { describe, expect, it } from 'vitest';
import {
  MIN_CENTER_PANE_WIDTH,
  PANEL_WIDTH_CONFIGS,
  clampDragPanelWidth,
  clampPanelWidth,
  createDefaultPanelWidths,
  getEffectiveViewportWidth,
  parseStoredPanelWidth,
  resolveWorkspacePanelWidths
} from './panelWidths';

describe('panelWidths', () => {
  it('provides expected default widths for all panels', () => {
    expect(createDefaultPanelWidths()).toEqual({
      graphLeft: 220,
      graphRight: 320,
      curriculumLeft: 260,
      curriculumRight: 320,
      quizLeft: 260
    });
  });

  it('clamps widths to per-panel min/max and handles non-finite inputs', () => {
    expect(clampPanelWidth('graphLeft', 100)).toBe(PANEL_WIDTH_CONFIGS.graphLeft.minWidth);
    expect(clampPanelWidth('graphLeft', 900)).toBe(PANEL_WIDTH_CONFIGS.graphLeft.maxWidth);
    expect(clampPanelWidth('graphRight', 512.6)).toBe(513);
    expect(clampPanelWidth('graphRight', Number.NaN)).toBe(
      PANEL_WIDTH_CONFIGS.graphRight.defaultWidth
    );
  });

  it('parses stored panel widths safely', () => {
    expect(parseStoredPanelWidth('quizLeft', '310')).toBe(310);
    expect(parseStoredPanelWidth('quizLeft', '50')).toBe(PANEL_WIDTH_CONFIGS.quizLeft.minWidth);
    expect(parseStoredPanelWidth('quizLeft', '999')).toBe(PANEL_WIDTH_CONFIGS.quizLeft.maxWidth);
    expect(parseStoredPanelWidth('quizLeft', null)).toBe(PANEL_WIDTH_CONFIGS.quizLeft.defaultWidth);
    expect(parseStoredPanelWidth('quizLeft', 'invalid')).toBe(
      PANEL_WIDTH_CONFIGS.quizLeft.defaultWidth
    );
  });

  it('computes effective viewport width accounting for zoom level', () => {
    expect(getEffectiveViewportWidth(1400, 100)).toBe(1400);
    expect(getEffectiveViewportWidth(1400, 125)).toBe(1120);
    expect(getEffectiveViewportWidth(1200, 80)).toBe(1500);
    expect(getEffectiveViewportWidth(0, 100)).toBe(0);
  });

  it('clamps drag width to protect the center pane and opposite panel', () => {
    // Available 1100, center min 320, left open at 260 => right max is 520
    expect(
      clampDragPanelWidth({
        panelId: 'graphRight',
        proposedWidth: 650,
        availableWidth: 1100,
        oppositeOpenWidth: 260
      })
    ).toBe(1100 - MIN_CENTER_PANE_WIDTH - 260);

    // Wide viewport allows up to panel max (700)
    expect(
      clampDragPanelWidth({
        panelId: 'graphRight',
        proposedWidth: 800,
        availableWidth: 1800,
        oppositeOpenWidth: 220
      })
    ).toBe(PANEL_WIDTH_CONFIGS.graphRight.maxWidth);
  });

  it('resolves workspace panel widths without shrinking when there is room', () => {
    expect(
      resolveWorkspacePanelWidths({
        availableWidth: 1440,
        leftPanel: { id: 'graphLeft', open: true, width: 300 },
        rightPanel: { id: 'graphRight', open: true, width: 500 }
      })
    ).toEqual({ leftWidth: 300, rightWidth: 500 });
  });

  it('trims open panels proportionally when viewport narrows to preserve center pane', () => {
    // Available 1024, center min 320 => max combined 704
    // Desired: left 400 (slack 220 above 180), right 600 (slack 340 above 260) => total 1000, excess 296
    const resolved = resolveWorkspacePanelWidths({
      availableWidth: 1024,
      leftPanel: { id: 'graphLeft', open: true, width: 400 },
      rightPanel: { id: 'graphRight', open: true, width: 600 }
    });
    expect(resolved.leftWidth + resolved.rightWidth).toBe(704);
    expect(resolved.leftWidth).toBeGreaterThanOrEqual(PANEL_WIDTH_CONFIGS.graphLeft.minWidth);
    expect(resolved.rightWidth).toBeGreaterThanOrEqual(PANEL_WIDTH_CONFIGS.graphRight.minWidth);
  });

  it('returns 0 for closed panels', () => {
    expect(
      resolveWorkspacePanelWidths({
        availableWidth: 1200,
        leftPanel: { id: 'curriculumLeft', open: false, width: 300 },
        rightPanel: { id: 'curriculumRight', open: true, width: 420 }
      })
    ).toEqual({ leftWidth: 0, rightWidth: 420 });
  });
});
