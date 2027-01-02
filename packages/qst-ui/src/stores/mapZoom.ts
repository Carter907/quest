export interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

export const MAP_MIN_ZOOM = 0.08;
export const MAP_MAX_ZOOM = 2.4;

/** The smallest zoom that a map opens at on a small screen, where its labels can still be read. */
export const COMPACT_OPENING_ZOOM = 1;

/** Space kept between the map and the edge of the screen. */
const OPENING_PAD = 32;

/** Exponential smoothing rate (1/s) for wheel zoom interpolation. */
export const WHEEL_ZOOM_SMOOTHING_LAMBDA = 16;

/** Log-scale convergence threshold below which smooth zoom snaps to targetScale. */
const LOG_SCALE_EPSILON = 0.001;

/** Standard mouse wheel sensitivity (per normalized pixel). ~12.7% per 100px notch. */
const WHEEL_PIXEL_SENSITIVITY = 0.0012;

/** Pinch-to-zoom (ctrlKey + wheel) sensitivity (trackpads emit smaller pixel deltas). */
const PINCH_PIXEL_SENSITIVITY = 0.0045;

/** Clamp single wheel event deltas to prevent huge jumps from hardware spikes. */
const MAX_NORMALIZED_DELTA = 240;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/** Centers a map that fits the screen. Otherwise centers `focus`, without leaving space past the map's ends. */
function placeAxis(screen: number, map: number, focus: number): number {
  if (map + OPENING_PAD * 2 <= screen) return (screen - map) / 2;
  return clamp(screen / 2 - focus, screen - OPENING_PAD - map, OPENING_PAD);
}

/** Where a map opens on a small screen: around `focus`, and zoomed in enough to read if the whole map wouldn't be. */
export function openingTransform(
  screen: { width: number; height: number },
  map: { width: number; height: number },
  focus: { x: number; y: number }
): ViewportTransform {
  const fit = Math.min(
    (screen.width - OPENING_PAD * 2) / map.width,
    (screen.height - OPENING_PAD * 2) / map.height
  );
  const scale = clamp(fit, COMPACT_OPENING_ZOOM, 1.1);
  return {
    x: placeAxis(screen.width, map.width * scale, focus.x * scale),
    y: placeAxis(screen.height, map.height * scale, focus.y * scale),
    scale
  };
}

/**
 * Normalize a WheelEvent's deltaY into CSS pixels across deltaMode variants
 * (pixel, line, page) and clamp extreme spikes.
 */
export function normalizeWheelDeltaY(
  deltaY: number,
  deltaMode: number,
  viewportHeight = 600
): number {
  let pixels = deltaY;
  if (deltaMode === 1) {
    // DOM_DELTA_LINE (e.g. Firefox mouse wheel)
    pixels = deltaY * 18;
  } else if (deltaMode === 2) {
    // DOM_DELTA_PAGE
    pixels = deltaY * Math.max(200, viewportHeight);
  }
  return clamp(pixels, -MAX_NORMALIZED_DELTA, MAX_NORMALIZED_DELTA);
}

/**
 * Convert a wheel event into a continuous multiplicative zoom factor.
 * Scrolling up (negative deltaY) zooms in (> 1); scrolling down zooms out (< 1).
 */
export function computeWheelZoomFactor(
  deltaY: number,
  deltaMode: number,
  ctrlKey: boolean,
  viewportHeight = 600
): number {
  const normalized = normalizeWheelDeltaY(deltaY, deltaMode, viewportHeight);
  if (normalized === 0) return 1;
  const sensitivity = ctrlKey ? PINCH_PIXEL_SENSITIVITY : WHEEL_PIXEL_SENSITIVITY;
  return Math.exp(-normalized * sensitivity);
}

/**
 * Compute a new ViewportTransform scaled to `nextScale` while keeping the
 * world point currently under `(cursorX, cursorY)` pinned to that exact pixel.
 */
export function zoomTransformAroundPoint(
  current: ViewportTransform,
  nextScale: number,
  cursorX: number,
  cursorY: number,
  minZoom = MAP_MIN_ZOOM,
  maxZoom = MAP_MAX_ZOOM
): ViewportTransform {
  const clampedScale = clamp(nextScale, minZoom, maxZoom);
  const ratio = clampedScale / current.scale;
  return {
    scale: clampedScale,
    x: cursorX - (cursorX - current.x) * ratio,
    y: cursorY - (cursorY - current.y) * ratio
  };
}

/**
 * Advance a smooth cursor-centered zoom by `dtMs` milliseconds using
 * frame-rate-independent exponential smoothing in log-scale space.
 */
export function stepSmoothZoom(
  current: ViewportTransform,
  targetScale: number,
  cursorX: number,
  cursorY: number,
  dtMs: number,
  options?: {
    minZoom?: number;
    maxZoom?: number;
    lambda?: number;
  }
): { transform: ViewportTransform; done: boolean } {
  const minZoom = options?.minZoom ?? MAP_MIN_ZOOM;
  const maxZoom = options?.maxZoom ?? MAP_MAX_ZOOM;
  const lambda = options?.lambda ?? WHEEL_ZOOM_SMOOTHING_LAMBDA;

  const clampedTarget = clamp(targetScale, minZoom, maxZoom);
  const logCurr = Math.log(current.scale);
  const logTarget = Math.log(clampedTarget);
  const logDiff = logTarget - logCurr;

  if (Math.abs(logDiff) <= LOG_SCALE_EPSILON) {
    return {
      transform: zoomTransformAroundPoint(
        current,
        clampedTarget,
        cursorX,
        cursorY,
        minZoom,
        maxZoom
      ),
      done: true
    };
  }

  const clampedDt = clamp(dtMs, 1, 64);
  const alpha = 1 - Math.exp(-lambda * (clampedDt / 1000));
  const nextScale = clamp(Math.exp(logCurr + logDiff * alpha), minZoom, maxZoom);
  const remaining = Math.abs(Math.log(clampedTarget) - Math.log(nextScale));

  if (remaining <= LOG_SCALE_EPSILON) {
    return {
      transform: zoomTransformAroundPoint(
        current,
        clampedTarget,
        cursorX,
        cursorY,
        minZoom,
        maxZoom
      ),
      done: true
    };
  }

  return {
    transform: zoomTransformAroundPoint(current, nextScale, cursorX, cursorY, minZoom, maxZoom),
    done: false
  };
}
