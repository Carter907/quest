/**
 * Resolves guide segments: comma-separated lines (`4`), ranges (`4-8`), headings (`## Title`) and
 * markers (`@id`, wrapped by `<!-- @id -->` and `<!-- /@id -->`).
 *
 * TypeScript twin of engine/graph/segments.go in the qst repository. Both run the cases in its
 * engine/graph/testdata/segments.json, which `make sync-segments` copies here, so change them together.
 */

export interface LineRange {
  start: number;
  end: number;
}

export interface ResolvedSegment extends LineRange {
  selector: string;
}

export interface Heading {
  line: number;
  level: number;
  text: string;
}

interface BodyStructure {
  lineCount: number;
  headings: Heading[];
  markers: Map<string, LineRange[]>;
  markerError: string | null;
}

const MARKER_ID = /^[a-zA-Z0-9_-]+$/;

/** True for a line holding only a segment marker comment. */
export function isSegmentMarkerLine(line: string): boolean {
  return /^\s*<!--\s*\/?@[a-zA-Z0-9_-]+\s*-->\s*$/.test(line);
}

function stripClosingHashes(title: string): string {
  const trimmed = title.trim();
  const withoutHashes = trimmed.replace(/#+$/, '');
  return withoutHashes === '' || /[ \t]$/.test(withoutHashes) ? withoutHashes.trim() : trimmed;
}

function parseFence(line: string): { char: string; length: number; closes: boolean } | null {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  if (!match) return null;
  const [, fence, rest] = match;
  if (fence[0] === '`' && rest.includes('`')) return null;
  return { char: fence[0], length: fence.length, closes: rest.trim() === '' };
}

function scanBody(body: string): BodyStructure {
  const lines = body === '' ? [] : body.replace(/\r\n/g, '\n').split('\n');
  const result: BodyStructure = {
    lineCount: lines.length,
    headings: [],
    markers: new Map(),
    markerError: null
  };
  const open = new Map<string, number>();
  const fail = (message: string) => {
    result.markerError ??= message;
  };
  let fence: { char: string; length: number } | null = null;

  lines.forEach((line, index) => {
    const lineNum = index + 1;
    const fenceLine = parseFence(line);
    if (fenceLine && !fence) {
      fence = fenceLine;
      return;
    }
    if (fence) {
      if (
        fenceLine &&
        fenceLine.char === fence.char &&
        fenceLine.length >= fence.length &&
        fenceLine.closes
      ) {
        fence = null;
      }
      return;
    }

    const heading = /^ {0,3}(#{1,6})(?:[ \t](.*))?$/.exec(line);
    const text = heading ? stripClosingHashes(heading[2] ?? '') : '';
    if (heading && text) {
      result.headings.push({ line: lineNum, level: heading[1].length, text });
      return;
    }

    const trimmed = line.trim();
    if (trimmed.length < 7 || !trimmed.startsWith('<!--') || !trimmed.endsWith('-->')) return;
    const inner = trimmed.slice(4, -3).trim();
    if (inner.startsWith('@')) {
      const id = inner.slice(1);
      if (!MARKER_ID.test(id)) {
        fail(`invalid opening segment marker on line ${lineNum}: ${trimmed}`);
      } else if (open.has(id)) {
        fail(
          `nested segment marker '@${id}' on line ${lineNum} (already opened on line ${open.get(id)})`
        );
      } else {
        open.set(id, lineNum);
      }
    } else if (inner.startsWith('/@')) {
      const id = inner.slice(2);
      const start = open.get(id);
      if (!MARKER_ID.test(id)) {
        fail(`invalid closing segment marker on line ${lineNum}: ${trimmed}`);
      } else if (start === undefined) {
        fail(`unmatched closing segment marker '/@${id}' on line ${lineNum}`);
      } else {
        open.delete(id);
        if (lines.slice(start, lineNum - 1).every((l) => l.trim() === '')) {
          fail(
            `empty segment marker '@${id}' on lines ${start}-${lineNum}: markers must enclose content`
          );
        } else {
          result.markers.set(id, [
            ...(result.markers.get(id) ?? []),
            { start, end: lineNum }
          ]);
        }
      }
    }
  });

  // Map keeps insertion order, so the first entry is the earliest unclosed marker.
  for (const [id, line] of open) {
    fail(`unclosed segment marker '@${id}' opened on line ${line}`);
  }
  return result;
}

function resolveHeading(body: string, scan: BodyStructure, token: string): LineRange {
  const hashes = /^#+/.exec(token)![0].length;
  if (hashes > 6) {
    throw new Error(
      `invalid heading selector '${token}': heading level must be 1 to 6 '#' characters`
    );
  }
  const after = token.slice(hashes);
  if (!/^[ \t]/.test(after)) {
    throw new Error(
      `invalid heading selector '${token}': expected space and heading title after '#'`
    );
  }
  const title = stripClosingHashes(after);
  if (!title) {
    throw new Error(`invalid heading selector '${token}': heading title cannot be empty`);
  }

  // The `iu` flags apply Unicode case folding, matching Go's strings.EqualFold.
  const sameTitle = new RegExp(`^${title.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}$`, 'iu');
  const matches = scan.headings.filter((h) => h.level === hashes && sameTitle.test(h.text));
  if (matches.length === 0) {
    throw new Error(`heading selector '${token}' not found in guide body`);
  }
  if (matches.length > 1) {
    throw new Error(
      `heading selector '${token}' is ambiguous (matches ${matches.length} headings in guide body)`
    );
  }

  const start = matches[0].line;
  const next = scan.headings.find((h) => h.line > start && h.level <= hashes);
  if (next) return { start, end: next.line - 1 };
  // The final newline ends the last line rather than starting another one.
  const end = body.endsWith('\n') ? scan.lineCount - 1 : scan.lineCount;
  return { start, end: Math.max(start, end) };
}

function resolveMarker(scan: BodyStructure, token: string): LineRange[] {
  const id = token.slice(1);
  if (!MARKER_ID.test(id)) {
    throw new Error(
      `invalid marker selector '${token}': identifier must contain only letters, digits, '_' or '-'`
    );
  }
  if (scan.markerError) throw new Error(scan.markerError);
  const ranges = scan.markers.get(id);
  if (!ranges) throw new Error(`marker selector '${token}' not found in guide body`);
  return ranges;
}

function parseLineNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\+?\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function resolveLines(token: string): LineRange {
  const parts = token.split('-');
  if (parts.length === 1) {
    const line = parseLineNumber(token);
    if (line === null) {
      throw new Error(
        `invalid selector '${token}': expected a line (4), range (4-8), heading (## Title) or marker (@id)`
      );
    }
    if (line < 1) throw new Error(`line number must be positive: ${line}`);
    return { start: line, end: line };
  }
  if (parts.length !== 2) throw new Error(`invalid range '${token}': expected start-end`);
  const start = parseLineNumber(parts[0]);
  const end = parseLineNumber(parts[1]);
  if (start === null || end === null) {
    throw new Error(`invalid range '${token}': start and end must be line numbers`);
  }
  if (start < 1) throw new Error(`start line must be positive: ${start}`);
  if (start > end) throw new Error(`start line ${start} is greater than end line ${end}`);
  return { start, end };
}

/**
 * Resolves every selector in `segment` against `fileBody` (see {@link toFileBody}), in written
 * order. Throws with a readable message when any selector is invalid.
 */
export function resolveSegment(fileBody: string, segment: string): ResolvedSegment[] {
  const resolved: ResolvedSegment[] = [];
  let scan: BodyStructure | null = null;
  for (const part of segment.split(',')) {
    const selector = part.trim();
    if (!selector) continue;
    if (selector.startsWith('#')) {
      scan ??= scanBody(fileBody);
      resolved.push({ ...resolveHeading(fileBody, scan, selector), selector });
    } else if (selector.startsWith('@')) {
      scan ??= scanBody(fileBody);
      resolved.push(...resolveMarker(scan, selector).map((range) => ({ ...range, selector })));
    } else {
      resolved.push({ ...resolveLines(selector), selector });
    }
  }
  if (resolved.length === 0) {
    throw new Error(`segment ${JSON.stringify(segment)} contains no selectors`);
  }
  return resolved;
}

/** Every heading that a segment could name, in order. */
export function listHeadings(fileBody: string): Heading[] {
  return scanBody(fileBody).headings;
}

/** Restores the final newline that loading strips from a guide's `body`. */
export function toFileBody(body: string | null | undefined): string {
  return body ? `${body}\n` : '';
}

function countLines(fileBody: string): number {
  return fileBody ? fileBody.replace(/\n$/, '').split('\n').length : 0;
}

/** Question segments use these values for "the whole guide" rather than specific lines. */
function coversWholeGuide(segment: string, lineCount: number): boolean {
  const s = segment.trim();
  return s === '' || s.toUpperCase() === 'ALL' || (s === '1-1' && lineCount > 1);
}

/** Clamps ranges to the body, sorts them, and merges any that touch or overlap. */
export function normalizeRanges(ranges: readonly LineRange[], lineCount = Infinity): LineRange[] {
  const max = Math.max(1, lineCount);
  const sorted = ranges
    .map(({ start, end }) => ({ start: Math.min(start, max), end: Math.min(end, max) }))
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: LineRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + 1) {
      last.end = Math.max(last.end, range.end);
    } else {
      merged.push(range);
    }
  }
  return merged;
}

/** Lines to highlight for a segment. Empty when it covers the whole guide or does not resolve. */
export function segmentToRanges(fileBody: string, segment: string | null | undefined): LineRange[] {
  const lineCount = countLines(fileBody);
  if (!segment || coversWholeGuide(segment, lineCount)) return [];
  try {
    return normalizeRanges(resolveSegment(fileBody, segment), lineCount);
  } catch {
    return [];
  }
}

/** Formats ranges in segment syntax, e.g. `4-8, 12`. */
export function formatRanges(ranges: readonly LineRange[], separator = ', '): string {
  return ranges
    .map(({ start, end }) => (start === end ? `${start}` : `${start}-${end}`))
    .join(separator);
}

export function rangesOverlap(ranges: readonly LineRange[], start: number, end: number): boolean {
  return ranges.some((range) => start <= range.end && end >= range.start);
}

/** Grows the selection into one range that also covers `added`. */
export function extendRanges(ranges: readonly LineRange[], added: LineRange): LineRange[] {
  const all = [...ranges, added];
  return [
    { start: Math.min(...all.map((r) => r.start)), end: Math.max(...all.map((r) => r.end)) }
  ];
}

/** Parses a `lines` URL parameter such as `4-8,12`, dropping parts that are not line numbers. */
export function parseLinesParam(raw: string): LineRange[] {
  const ranges: LineRange[] = [];
  for (const part of raw.split(',')) {
    const [first, second] = part.split('-').map((n) => parseInt(n, 10));
    if (first >= 1) ranges.push({ start: first, end: second >= first ? second : first });
  }
  return normalizeRanges(ranges);
}

/** Labels a stored segment. The prefix goes on line numbers only: `Lines 4-8`, but `## Limits`. */
export function segmentLabel(segment: string | null | undefined, linePrefix: string): string {
  const s = (segment ?? '').trim();
  if (coversWholeGuide(s, 0)) return 'Whole guide';
  return /(^|,)\s*[#@]/.test(s) ? s : `${linePrefix}${s}`;
}

/** Labels a stored segment for readers, who don't need the selector's syntax: `Limits`, not `## Limits`. */
export function readerSegmentLabel(segment: string | null | undefined, linePrefix: string): string {
  return segmentLabel(segment, linePrefix)
    .split(',')
    .map((part) => {
      const label = part.trim();
      return label.startsWith('#') ? stripClosingHashes(label.replace(/^#+/, '')) : label;
    })
    .join(', ');
}

/** Describes what a segment resolves to while it is being typed. */
export function describeSegment(
  fileBody: string,
  segment: string,
  options: { allowWholeGuide?: boolean } = {}
): { text: string; error: boolean } {
  const lineCount = countLines(fileBody);
  if (options.allowWholeGuide && coversWholeGuide(segment, lineCount)) {
    return { text: 'Whole guide', error: false };
  }
  try {
    const resolved = resolveSegment(fileBody, segment);
    const outside = resolved.find((r) => r.end > lineCount);
    if (outside) {
      return { text: `'${outside.selector}' is past the last line (${lineCount})`, error: true };
    }
    return { text: `Lines ${formatRanges(normalizeRanges(resolved))}`, error: false };
  } catch (err) {
    return { text: err instanceof Error ? err.message : String(err), error: true };
  }
}
