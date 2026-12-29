import { describe, expect, it } from 'vitest';
import { locateNote, quoteRanges } from './noteAnchors';

const lines = (text: string) => text.split('\n');
const note = (start: number, end: number, quote: string) => ({ passages: [{ start, end, quote }] });

describe('quoteRanges', () => {
  it('copies each range without blank lines around it', () => {
    expect(quoteRanges(lines('a\n\nb\nc\n\nd'), [{ start: 2, end: 5 }, { start: 6, end: 9 }])).toEqual([
      { start: 3, end: 4, quote: 'b\nc' },
      { start: 6, end: 6, quote: 'd' }
    ]);
    expect(quoteRanges(lines('a\n\nb'), [{ start: 2, end: 2 }])).toEqual([]);
  });
});

describe('locateNote', () => {
  it('follows text that moved', () => {
    expect(locateNote(lines('new\n\na\nb'), note(1, 2, 'a\nb'))).toEqual({
      ranges: [{ start: 3, end: 4 }],
      missing: []
    });
  });

  it('takes the nearest copy of repeated text', () => {
    const body = lines('x\n\nx\n\n\n\nx');
    expect(locateNote(body, note(4, 4, 'x')).ranges).toEqual([{ start: 3, end: 3 }]);
    expect(locateNote(body, note(9, 9, 'x')).ranges).toEqual([{ start: 7, end: 7 }]);
  });

  it('ignores space at the ends of lines', () => {
    expect(locateNote(lines('a  \nb\r'), note(1, 2, 'a\nb ')).missing).toEqual([]);
  });

  it('keeps the quote of text that was edited or removed', () => {
    const passages = [
      { start: 1, end: 1, quote: 'kept' },
      { start: 3, end: 3, quote: 'gone' }
    ];
    expect(locateNote(lines('intro\nkept\ngone too'), { passages })).toEqual({
      ranges: [{ start: 2, end: 2 }],
      missing: [passages[1]]
    });
    expect(locateNote([''], note(1, 1, 'a')).ranges).toEqual([]);
  });

  it('has no place for a note on the whole guide', () => {
    expect(locateNote(lines('a'), {})).toEqual({ ranges: [], missing: [] });
  });
});
