import { useLayoutEffect, useRef, type RefObject } from 'react';

/** What a reader does to move the page themselves. */
const READER_MOVES = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/** Returns a guide's scrolling element to where the reader left it, and remembers where they go from there. */
export function useReadingPosition(
  guideId: string | undefined,
  positions: Map<string, number> | undefined
): RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !guideId || !positions) return;

    const remember = () => positions.set(guideId, el.scrollTop);
    const saved = positions.get(guideId) ?? 0;
    if (saved === 0) {
      el.addEventListener('scroll', remember, { passive: true });
      return () => el.removeEventListener('scroll', remember);
    }

    // Images that load late change the height, so hold the position until the reader moves.
    const restore = () => {
      el.scrollTop = saved;
    };
    const resized = new ResizeObserver(restore);
    const release = () => {
      resized.disconnect();
      for (const move of READER_MOVES) window.removeEventListener(move, release, true);
      el.addEventListener('scroll', remember, { passive: true });
    };
    restore();
    for (const child of el.children) resized.observe(child);
    for (const move of READER_MOVES) {
      window.addEventListener(move, release, { capture: true, passive: true });
    }
    return () => {
      release();
      el.removeEventListener('scroll', remember);
    };
  }, [guideId, positions]);

  return ref;
}
