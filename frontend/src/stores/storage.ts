import type { AnchorTiming, DeckStatusFilter } from './types';

export const PREF_KEYS = {
  practiceFilter: 'qst_studio_practice_filter',
  practiceShuffled: 'qst_studio_practice_shuffled',
  practiceAnchorTiming: 'qst_studio_practice_anchor_timing',
  quizFilter: 'qst_studio_quiz_filter',
  quizShuffled: 'qst_studio_quiz_shuffled',
  theme: 'qst_studio_theme'
} as const;

export function readStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

export function parseDeckFilter(raw: string | null): DeckStatusFilter {
  if (raw === 'unseen' || raw === 'needs_review' || raw === 'all') {
    return raw;
  }
  return 'all';
}

export function parseAnchorTiming(raw: string | null): AnchorTiming {
  if (raw === 'always' || raw === 'after_check') {
    return raw;
  }
  return 'after_check';
}
