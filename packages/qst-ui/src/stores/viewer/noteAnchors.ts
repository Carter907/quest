import type { journal } from '../../models';
import { normalizeRanges, type LineRange } from '../segments';

export interface NotePlace {
  /** Where the note's passages are now, sorted. Empty for a note on the whole guide. */
  ranges: LineRange[];
  /** The passages that the guide no longer has. */
  missing: journal.PassageDTO[];
}

const isBlank = (line: string) => line.trim() === '';

/** Copies the highlighted lines, without blank ones at either end. */
export function quoteRanges(lines: readonly string[], ranges: readonly LineRange[]): journal.PassageDTO[] {
  return ranges.flatMap((range) => {
    let start = Math.max(1, range.start);
    let end = Math.min(lines.length, range.end);
    while (start <= end && isBlank(lines[start - 1])) start++;
    while (end >= start && isBlank(lines[end - 1])) end--;
    return start > end ? [] : [{ start, end, quote: lines.slice(start - 1, end).join('\n') }];
  });
}

/** Finds a passage's text, taking the copy nearest to where it was. */
function findPassage(lines: readonly string[], passage: journal.PassageDTO): LineRange | null {
  const quote = passage.quote.split('\n').map((line) => line.trimEnd());
  let best: number | null = null;
  for (let at = 0; at + quote.length <= lines.length; at++) {
    if (!quote.every((line, i) => line === lines[at + i].trimEnd())) continue;
    const start = at + 1;
    if (best === null || Math.abs(start - passage.start) < Math.abs(best - passage.start)) best = start;
  }
  return best === null ? null : { start: best, end: best + quote.length - 1 };
}

/** Finds a note's passages in a guide that may have been edited since the note was written. */
export function locateNote(lines: readonly string[], note: Pick<journal.NoteDTO, 'passages'>): NotePlace {
  const ranges: LineRange[] = [];
  const missing: journal.PassageDTO[] = [];
  for (const passage of note.passages ?? []) {
    const range = findPassage(lines, passage);
    if (range) ranges.push(range);
    else missing.push(passage);
  }
  return { ranges: normalizeRanges(ranges), missing };
}
