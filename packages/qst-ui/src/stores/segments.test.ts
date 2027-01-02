import { describe, expect, it } from 'vitest';
import sharedCases from './testdata/segments.json';
import {
  describeSegment,
  extendRanges,
  formatRanges,
  isSegmentMarkerLine,
  normalizeRanges,
  parseLinesParam,
  resolveSegment,
  readerSegmentLabel,
  segmentLabel,
  segmentToRanges,
  toFileBody
} from './segments';

interface SharedCase {
  name: string;
  body: string;
  segment: string;
  ranges?: number[][];
  error?: string;
}

describe('resolveSegment (cases shared with the engine)', () => {
  it.each(sharedCases as SharedCase[])('$name', ({ body, segment, ranges, error }) => {
    if (error) {
      expect(() => resolveSegment(body, segment)).toThrow(error);
    } else {
      expect(resolveSegment(body, segment).map((r) => [r.start, r.end])).toEqual(ranges);
    }
  });
});

describe('segment helpers', () => {
  const body = toFileBody('# T\nintro\n## Limits\na\nb\n## Next\nc');

  it('highlights every range, clamped, sorted and merged', () => {
    expect(segmentToRanges(body, '7, ## Limits, 1')).toEqual([
      { start: 1, end: 1 },
      { start: 3, end: 5 },
      { start: 7, end: 7 }
    ]);
    expect(segmentToRanges(body, '2-3, 4-99')).toEqual([{ start: 2, end: 7 }]);
  });

  it('highlights nothing for whole-guide or unresolvable segments', () => {
    for (const segment of ['', 'ALL', 'all', '1-1', '## Nope', undefined]) {
      expect(segmentToRanges(body, segment)).toEqual([]);
    }
    expect(segmentToRanges(body, '1')).toEqual([{ start: 1, end: 1 }]);
    expect(segmentToRanges(toFileBody('only'), '1-1')).toEqual([{ start: 1, end: 1 }]);
  });

  it('formats and extends selections', () => {
    expect(formatRanges([{ start: 4, end: 8 }, { start: 12, end: 12 }])).toBe('4-8, 12');
    expect(
      extendRanges([{ start: 4, end: 5 }, { start: 9, end: 9 }], { start: 2, end: 3 })
    ).toEqual([{ start: 2, end: 9 }]);
    expect(normalizeRanges([])).toEqual([]);
  });

  it('parses the lines URL parameter leniently', () => {
    expect(parseLinesParam('12-15,4-8')).toEqual([
      { start: 4, end: 8 },
      { start: 12, end: 15 }
    ]);
    expect(parseLinesParam('10-4')).toEqual([{ start: 10, end: 10 }]);
    expect(parseLinesParam('0-5,x,')).toEqual([]);
  });

  it('labels line numbers but leaves named selectors alone', () => {
    expect(segmentLabel('4-8, 12', 'Lines ')).toBe('Lines 4-8, 12');
    expect(segmentLabel('4, ## Limits', 'L')).toBe('4, ## Limits');
    expect(segmentLabel('@limits', 'L')).toBe('@limits');
    expect(segmentLabel('ALL', 'L')).toBe('Whole guide');
  });

  it('leaves heading syntax out of labels for readers', () => {
    expect(readerSegmentLabel('## Finding Delta, ### C# ##', 'L')).toBe('Finding Delta, C#');
    expect(readerSegmentLabel('4-8,12', 'Lines ')).toBe('Lines 4-8, 12');
    expect(readerSegmentLabel('', 'L')).toBe('Whole guide');
  });

  it('describes a segment as it is typed', () => {
    expect(describeSegment(body, '## limits')).toEqual({ text: 'Lines 3-5', error: false });
    expect(describeSegment(body, '5-8')).toEqual({
      text: "'5-8' is past the last line (7)",
      error: true
    });
    expect(describeSegment(body, '## Lim').error).toBe(true);
    expect(describeSegment(body, '').error).toBe(true);
    expect(describeSegment(body, '', { allowWholeGuide: true }).text).toBe('Whole guide');
  });

  it('recognises marker comment lines', () => {
    expect(isSegmentMarkerLine('<!-- @a -->')).toBe(true);
    expect(isSegmentMarkerLine('  <!--/@a-1-->')).toBe(true);
    expect(isSegmentMarkerLine('<!-- note -->')).toBe(false);
    expect(isSegmentMarkerLine('text <!-- @a -->')).toBe(false);
  });
});
