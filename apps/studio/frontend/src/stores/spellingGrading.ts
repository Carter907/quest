import type { quiz } from '../../wailsjs/go/models';

export const DEFAULT_SPELLING_REVEAL_RATIO = 0.35;

export interface SpellingMaskState {
  answerChars: string[];
  revealed: boolean[];
}

export type SpellingGradeResult =
  | { ok: true; isCorrect: boolean; matchedAnswer?: string }
  | { ok: false; error: string };

export type SpellingDiffStatus = 'match' | 'mismatch' | 'missing' | 'space';

export interface SpellingDiffTile {
  char: string;
  status: SpellingDiffStatus;
  typedChar?: string;
}

/**
 * Returns true for alphanumeric/letter characters that can be hidden by auto-masking.
 * Spaces and punctuation stay visible so word boundaries and hyphens remain clear.
 */
export function isMaskableChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch);
}

/**
 * Builds the character array and revealed-boolean mask for a spelling item.
 * Uses the author's explicit `mask` if provided and length-compatible; otherwise
 * randomly reveals `reveal_ratio` (default 0.35) of maskable characters while
 * guaranteeing at least 1 revealed and 1 hidden character when length >= 2.
 */
export function buildSpellingMask(
  spec?: quiz.SpellingSpecDTO | null,
  rng: () => number = Math.random
): SpellingMaskState {
  const answer = (spec?.answer || '').trim();
  const answerChars = Array.from(answer);
  if (answerChars.length === 0) {
    return { answerChars: [], revealed: [] };
  }

  const explicitMask = (spec?.mask || '').trim();
  if (explicitMask) {
    const maskChars = Array.from(explicitMask);
    if (maskChars.length === answerChars.length) {
      return {
        answerChars,
        revealed: maskChars.map((ch) => ch !== '_')
      };
    }
  }

  const revealed = answerChars.map((ch) => !isMaskableChar(ch));
  const maskableIndices: number[] = [];
  for (let i = 0; i < answerChars.length; i++) {
    if (isMaskableChar(answerChars[i])) {
      maskableIndices.push(i);
    }
  }

  if (maskableIndices.length <= 1) {
    for (const idx of maskableIndices) {
      revealed[idx] = false;
    }
    return { answerChars, revealed };
  }

  const rawRatio = spec?.reveal_ratio;
  const ratio =
    typeof rawRatio === 'number' && Number.isFinite(rawRatio) && rawRatio > 0 && rawRatio < 1
      ? rawRatio
      : DEFAULT_SPELLING_REVEAL_RATIO;

  const revealCount = Math.max(
    1,
    Math.min(maskableIndices.length - 1, Math.round(maskableIndices.length * ratio))
  );

  // Fisher-Yates shuffle over maskable indices
  const shuffled = [...maskableIndices];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  for (let i = 0; i < revealCount; i++) {
    revealed[shuffled[i]] = true;
  }

  return { answerChars, revealed };
}

function normalizeForCompare(text: string, caseSensitive: boolean): string {
  const trimmed = text.trim();
  return caseSensitive ? trimmed : trimmed.toLowerCase();
}

/**
 * Grades a user's typed spelling response against `spec.answer` and any `spec.accepted_answers`.
 */
export function gradeSpellingAnswer(
  rawInput: string,
  spec?: quiz.SpellingSpecDTO | null
): SpellingGradeResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a spelling answer.' };
  }
  if (!spec || !(spec.answer || '').trim()) {
    return { ok: false, error: 'Spelling item is missing an expected answer.' };
  }

  const caseSensitive = Boolean(spec.case_sensitive);
  const normUser = normalizeForCompare(trimmed, caseSensitive);

  const candidates = [spec.answer, ...(spec.accepted_answers || [])]
    .map((s) => (s || '').trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    if (normalizeForCompare(candidate, caseSensitive) === normUser) {
      return { ok: true, isCorrect: true, matchedAnswer: candidate };
    }
  }

  return { ok: true, isCorrect: false };
}

function charsEqual(a: string, b: string, caseSensitive: boolean): boolean {
  return caseSensitive ? a === b : a.toLowerCase() === b.toLowerCase();
}

/**
 * Computes per-character diff statuses for each character of `targetAnswer` against `userInput`
 * using Levenshtein edit-distance alignment so single insertions/deletions do not cascade errors.
 */
export function diffSpellingChars(
  userInput: string,
  targetAnswer: string,
  caseSensitive = false
): SpellingDiffTile[] {
  const target = Array.from((targetAnswer || '').trim());
  const typed = Array.from((userInput || '').trim());
  const m = target.length;
  const n = typed.length;

  // dp[i][j] = minimum edit distance between target[0..i-1] and typed[0..j-1]
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = charsEqual(target[i - 1], typed[j - 1], caseSensitive) ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + cost, // match or substitute
        dp[i - 1][j] + 1, // delete from target (missing in user input)
        dp[i][j - 1] + 1 // insert in user input (extra char)
      );
    }
  }

  // Backtrack to assign status to each target character
  const tiles: SpellingDiffTile[] = new Array(m);
  let i = m;
  let j = n;
  while (i > 0) {
    const ch = target[i - 1];
    if (j > 0 && charsEqual(ch, typed[j - 1], caseSensitive) && dp[i][j] === dp[i - 1][j - 1]) {
      tiles[i - 1] = {
        char: ch,
        status: /\s/.test(ch) ? 'space' : 'match',
        typedChar: typed[j - 1]
      };
      i--;
      j--;
    } else if (j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      tiles[i - 1] = {
        char: ch,
        status: /\s/.test(ch) ? 'space' : 'mismatch',
        typedChar: typed[j - 1]
      };
      i--;
      j--;
    } else if (dp[i][j] === dp[i - 1][j] + 1) {
      tiles[i - 1] = {
        char: ch,
        status: /\s/.test(ch) ? 'space' : 'missing'
      };
      i--;
    } else {
      // Extra character in user input; consume it without advancing target
      j--;
    }
  }

  return tiles;
}
