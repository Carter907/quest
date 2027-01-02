import { useEffect, type RefObject } from 'react';
import { reaction } from 'mobx';
import type { LayoutStore } from '../../stores/layoutStore';
import { READER_MOVES } from './useReadingPosition';

/** How far below the top of the page a block counts as the one being read. */
const READING_OFFSET = 80;

function findLineInView(el: HTMLElement): number | null {
  const rows = [...el.querySelectorAll<HTMLElement>('[data-line]')];
  const atEnd = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
  const edge = el.getBoundingClientRect().top + READING_OFFSET;
  const row = atEnd
    ? rows.at(-1)
    : (rows.filter((each) => each.getBoundingClientRect().top <= edge).at(-1) ?? rows[0]);
  return row ? Number(row.dataset.line) : null;
}

/** Keeps the layout up to date with the line being read, and scrolls to the lines it asks for. */
export function useReaderLine(
  ref: RefObject<HTMLElement | null>,
  layout: LayoutStore<string>,
  guideId: string | undefined,
  isEditing: boolean
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !guideId || isEditing) return;

    let frame = 0;
    // A short section near the end can't reach the top, so the one that was asked for counts as
    // the one being read until the reader moves.
    let jumped = false;

    const measure = () => {
      frame = 0;
      if (!jumped) layout.setReaderLine(findLineInView(el));
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };
    const release = () => {
      jumped = false;
    };
    const stopJumps = reaction(
      () => layout.readerJumpLine,
      () => {
        const line = layout.takeReaderJump();
        if (line === null) return;
        jumped = true;
        layout.setReaderLine(line);
        const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        el.querySelector(`[data-line="${line}"]`)?.scrollIntoView({
          behavior: still ? 'auto' : 'smooth',
          block: 'start'
        });
      },
      { fireImmediately: true }
    );

    measure();
    el.addEventListener('scroll', schedule, { passive: true });
    for (const move of READER_MOVES) {
      window.addEventListener(move, release, { capture: true, passive: true });
    }
    return () => {
      stopJumps();
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', schedule);
      for (const move of READER_MOVES) window.removeEventListener(move, release, true);
      layout.setReaderLine(null);
    };
  }, [ref, layout, guideId, isEditing]);
}
