import { describe, expect, it } from 'vitest';
import {
  computeWheelZoomFactor,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  normalizeWheelDeltaY,
  openingTransform,
  stepSmoothZoom,
  zoomTransformAroundPoint,
  type ViewportTransform
} from './mapZoom';

describe('openingTransform', () => {
  const phone = { width: 390, height: 760 };

  it('keeps a wide map readable, around the chosen guide', () => {
    const { x, y, scale } = openingTransform(phone, { width: 1900, height: 200 }, { x: 900, y: 80 });
    expect(scale).toBe(1);
    expect(x + 900).toBe(195); // the middle of the screen
    expect(y).toBe(280); // the map is short enough to center whole
  });

  it('leaves no empty space past the ends of the map', () => {
    const map = { width: 1900, height: 200 };
    expect(openingTransform(phone, map, { x: 90, y: 80 }).x).toBe(32);
    expect(openingTransform(phone, map, { x: 1850, y: 80 }).x).toBe(390 - 32 - 1900);
  });

  it('shows all of a small map', () => {
    expect(openingTransform(phone, { width: 300, height: 100 }, { x: 10, y: 10 })).toMatchObject({
      x: expect.closeTo((390 - 300 * (326 / 300)) / 2),
      scale: expect.closeTo(326 / 300)
    });
  });
});

describe('mapZoom', () => {
  it('normalizes wheel deltas across pixel, line, and page modes and clamps spikes', () => {
    expect(normalizeWheelDeltaY(50, 0)).toBe(50);
    expect(normalizeWheelDeltaY(-3, 1)).toBe(-54);
    expect(normalizeWheelDeltaY(1, 2, 500)).toBe(240);
    expect(normalizeWheelDeltaY(-9999, 0)).toBe(-240);
  });

  it('produces proportional continuous zoom factors for small and large wheel deltas', () => {
    const tinyZoomIn = computeWheelZoomFactor(-5, 0, false);
    const notchZoomIn = computeWheelZoomFactor(-100, 0, false);
    const notchZoomOut = computeWheelZoomFactor(100, 0, false);
    const pinchZoomIn = computeWheelZoomFactor(-10, 0, true);

    expect(tinyZoomIn).toBeGreaterThan(1);
    expect(tinyZoomIn).toBeLessThan(notchZoomIn);
    expect(notchZoomIn).toBeCloseTo(1.1275, 3);
    expect(notchZoomIn * notchZoomOut).toBeCloseTo(1, 6);
    expect(pinchZoomIn).toBeGreaterThan(computeWheelZoomFactor(-10, 0, false));
    expect(computeWheelZoomFactor(0, 0, false)).toBe(1);
  });

  it('keeps the world point under the cursor pinned when zooming', () => {
    const start: ViewportTransform = { x: 40, y: -30, scale: 0.8 };
    const cursorX = 320;
    const cursorY = 180;
    const worldXBefore = (cursorX - start.x) / start.scale;
    const worldYBefore = (cursorY - start.y) / start.scale;

    const next = zoomTransformAroundPoint(start, 1.5, cursorX, cursorY);
    const worldXAfter = (cursorX - next.x) / next.scale;
    const worldYAfter = (cursorY - next.y) / next.scale;

    expect(next.scale).toBe(1.5);
    expect(worldXAfter).toBeCloseTo(worldXBefore, 6);
    expect(worldYAfter).toBeCloseTo(worldYBefore, 6);
  });

  it('smoothly converges to targetScale while preserving cursor anchor on every frame', () => {
    let curr: ViewportTransform = { x: 100, y: 50, scale: 1 };
    const targetScale = 1.6;
    const cursorX = 400;
    const cursorY = 250;
    const worldX = (cursorX - curr.x) / curr.scale;
    const worldY = (cursorY - curr.y) / curr.scale;

    let done = false;
    let frames = 0;
    while (!done && frames < 120) {
      const prevScale = curr.scale;
      const res = stepSmoothZoom(curr, targetScale, cursorX, cursorY, 16.67);
      curr = res.transform;
      done = res.done;
      frames++;

      expect(curr.scale).toBeGreaterThanOrEqual(prevScale);
      expect((cursorX - curr.x) / curr.scale).toBeCloseTo(worldX, 5);
      expect((cursorY - curr.y) / curr.scale).toBeCloseTo(worldY, 5);
    }

    expect(done).toBe(true);
    expect(frames).toBeGreaterThan(3);
    expect(frames).toBeLessThan(60);
    expect(curr.scale).toBeCloseTo(targetScale, 6);
  });

  it('clamps smooth zoom targets to min and max bounds', () => {
    const start: ViewportTransform = { x: 0, y: 0, scale: 1 };
    const over = stepSmoothZoom(start, 10, 100, 100, 16);
    expect(over.transform.scale).toBeLessThanOrEqual(MAP_MAX_ZOOM);

    const atMin = stepSmoothZoom({ x: 0, y: 0, scale: MAP_MIN_ZOOM }, 0.01, 100, 100, 16);
    expect(atMin.done).toBe(true);
    expect(atMin.transform.scale).toBe(MAP_MIN_ZOOM);
  });
});
