import type { journal, practice } from './models';
import {
  getQuizRecordKey,
  type AnchorTiming,
  type DeckStatusFilter
} from './stores/types';
import { isNote } from './stores/viewer/notesBackend';

const KEYS = {
  practiceHistory: 'qst_practice_history_v1',
  quizHistory: 'qst_quiz_history_v1',
  curriculumChecks: 'qst_curriculum_checks_v1',
  uiZoom: 'qst_ui_zoom',
  theme: 'qst_theme',
  practiceFilter: 'qst_practice_filter',
  practiceShuffled: 'qst_practice_shuffled',
  practiceAnchorTiming: 'qst_practice_anchor_timing',
  quizFilter: 'qst_quiz_filter',
  quizShuffled: 'qst_quiz_shuffled',
  guideSidebarViewMode: 'qst_guide_sidebar_view_mode',
  guideSidebarCollapsed: 'qst_guide_sidebar_collapsed',
  graphLeftPaneOpen: 'qst_graph_left_pane_open',
  graphRightPaneOpen: 'qst_graph_right_pane_open'
} as const;

export const PREF_KEYS = {
  uiZoom: KEYS.uiZoom,
  theme: KEYS.theme,
  practiceFilter: KEYS.practiceFilter,
  practiceShuffled: KEYS.practiceShuffled,
  practiceAnchorTiming: KEYS.practiceAnchorTiming,
  quizFilter: KEYS.quizFilter,
  quizShuffled: KEYS.quizShuffled,
  guideSidebarViewMode: KEYS.guideSidebarViewMode,
  guideSidebarCollapsed: KEYS.guideSidebarCollapsed,
  graphLeftPaneOpen: KEYS.graphLeftPaneOpen,
  graphRightPaneOpen: KEYS.graphRightPaneOpen
} as const;

let progressScope = '';

/**
 * Keeps this graph's progress and notes apart from those of other graphs on the same website. `scope` is the graph's
 * address there. Call it before loading any of them.
 */
export function scopeProgress(scope: string): void {
  progressScope = scope;
}

/** Name to store something under that belongs to one graph. */
export function progressKey(key: string): string {
  return progressScope ? `${key}::${progressScope}` : key;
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

export function removeStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadPracticeHistory(): Record<string, practice.PracticeRecordDTO> {
  const raw = readStorage(progressKey(KEYS.practiceHistory));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, practice.PracticeRecordDTO>;
    }
  } catch {
    // ignore corrupted storage
  }
  return {};
}

export function savePracticeHistory(history: Record<string, practice.PracticeRecordDTO>): void {
  writeStorage(progressKey(KEYS.practiceHistory), JSON.stringify(history));
}

export function recordPracticeAttemptLocal(
  current: Record<string, practice.PracticeRecordDTO>,
  itemId: string,
  guideId: string,
  correct: boolean
): Record<string, practice.PracticeRecordDTO> {
  const prev = current[itemId];
  const nextRecord: practice.PracticeRecordDTO = {
    item_id: itemId,
    guide_id: guideId || prev?.guide_id || '',
    attempts: (prev?.attempts || 0) + 1,
    correct_count: (prev?.correct_count || 0) + (correct ? 1 : 0),
    last_correct: correct,
    last_attempted_at: new Date().toISOString()
  };
  const updated = { ...current, [itemId]: nextRecord };
  savePracticeHistory(updated);
  return updated;
}

export function loadQuizHistory(): Record<string, practice.QuizPracticeRecordDTO> {
  const raw = readStorage(progressKey(KEYS.quizHistory));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, practice.QuizPracticeRecordDTO>;
    }
  } catch {
    // ignore corrupted storage
  }
  return {};
}

export function saveQuizHistory(history: Record<string, practice.QuizPracticeRecordDTO>): void {
  writeStorage(progressKey(KEYS.quizHistory), JSON.stringify(history));
}

export function recordQuizAttemptLocal(
  current: Record<string, practice.QuizPracticeRecordDTO>,
  quizId: string,
  itemId: string,
  correct: boolean
): Record<string, practice.QuizPracticeRecordDTO> {
  const key = getQuizRecordKey(quizId, itemId);
  const prev = current[key];
  const nextRecord: practice.QuizPracticeRecordDTO = {
    key,
    quiz_id: quizId,
    item_id: itemId,
    attempts: (prev?.attempts || 0) + 1,
    correct_count: (prev?.correct_count || 0) + (correct ? 1 : 0),
    last_correct: correct,
    last_attempted_at: new Date().toISOString()
  };
  const updated = { ...current, [key]: nextRecord };
  saveQuizHistory(updated);
  return updated;
}

export function loadCurriculumChecks(): Record<string, boolean> {
  const raw = readStorage(progressKey(KEYS.curriculumChecks));
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'boolean' && v) {
          out[k] = true;
        }
      }
      return out;
    }
  } catch {
    // ignore corrupted storage
  }
  return {};
}

export function saveCurriculumChecks(checks: Record<string, boolean>): void {
  writeStorage(progressKey(KEYS.curriculumChecks), JSON.stringify(checks));
}

export function setCurriculumCheckLocal(
  current: Record<string, boolean>,
  checkKey: string,
  completed: boolean
): Record<string, boolean> {
  const updated = { ...current };
  if (completed) {
    updated[checkKey] = true;
  } else {
    delete updated[checkKey];
  }
  saveCurriculumChecks(updated);
  return updated;
}

export interface ProgressBackupPayload {
  schema_version: 1;
  exported_at: string;
  graph_title?: string;
  practice_history: Record<string, practice.PracticeRecordDTO>;
  quiz_history: Record<string, practice.QuizPracticeRecordDTO>;
  curriculum_checks?: Record<string, boolean>;
  notes?: Record<string, journal.NoteDTO>;
}

export function serializeProgressBackup(
  graphTitle: string,
  practiceHistory: Record<string, practice.PracticeRecordDTO>,
  quizHistory: Record<string, practice.QuizPracticeRecordDTO>,
  curriculumChecks: Record<string, boolean> = {},
  notes: Record<string, journal.NoteDTO> = {}
): string {
  const payload: ProgressBackupPayload = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    graph_title: graphTitle,
    practice_history: practiceHistory,
    quiz_history: quizHistory,
    ...(Object.keys(curriculumChecks).length > 0 ? { curriculum_checks: curriculumChecks } : {}),
    ...(Object.keys(notes).length > 0 ? { notes } : {})
  };
  return JSON.stringify(payload, null, 2) + '\n';
}

export function parseProgressBackup(rawText: string): {
  practiceHistory: Record<string, practice.PracticeRecordDTO>;
  quizHistory: Record<string, practice.QuizPracticeRecordDTO>;
  curriculumChecks: Record<string, boolean>;
  notes: journal.NoteDTO[];
  /** How many notes were left out because they're damaged. */
  damagedNoteCount: number;
  practiceCount: number;
  quizCount: number;
  curriculumCheckCount: number;
} {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Invalid JSON file');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup file must be a JSON object');
  }

  const practiceHistory: Record<string, practice.PracticeRecordDTO> = {};
  if (parsed.practice_history && typeof parsed.practice_history === 'object') {
    for (const [k, v] of Object.entries(parsed.practice_history)) {
      const rec = v as any;
      if (rec && typeof rec === 'object' && typeof rec.attempts === 'number') {
        practiceHistory[k] = {
          item_id: typeof rec.item_id === 'string' ? rec.item_id : k,
          guide_id: typeof rec.guide_id === 'string' ? rec.guide_id : '',
          attempts: Math.max(0, Math.floor(rec.attempts)),
          correct_count: Math.max(0, Math.floor(Number(rec.correct_count) || 0)),
          last_correct: Boolean(rec.last_correct),
          last_attempted_at: typeof rec.last_attempted_at === 'string' ? rec.last_attempted_at : ''
        };
      }
    }
  }

  const quizHistory: Record<string, practice.QuizPracticeRecordDTO> = {};
  if (parsed.quiz_history && typeof parsed.quiz_history === 'object') {
    for (const [k, v] of Object.entries(parsed.quiz_history)) {
      const rec = v as any;
      if (rec && typeof rec === 'object' && typeof rec.attempts === 'number') {
        quizHistory[k] = {
          key: typeof rec.key === 'string' && rec.key ? rec.key : k,
          quiz_id: typeof rec.quiz_id === 'string' ? rec.quiz_id : '',
          item_id: typeof rec.item_id === 'string' ? rec.item_id : '',
          attempts: Math.max(0, Math.floor(rec.attempts)),
          correct_count: Math.max(0, Math.floor(Number(rec.correct_count) || 0)),
          last_correct: Boolean(rec.last_correct),
          last_attempted_at: typeof rec.last_attempted_at === 'string' ? rec.last_attempted_at : ''
        };
      }
    }
  }

  const curriculumChecks: Record<string, boolean> = {};
  if (parsed.curriculum_checks && typeof parsed.curriculum_checks === 'object') {
    for (const [k, v] of Object.entries(parsed.curriculum_checks)) {
      if (typeof v === 'boolean' && v) {
        curriculumChecks[k] = true;
      }
    }
  }

  const savedNotes = Object.values(
    parsed.notes && typeof parsed.notes === 'object' ? parsed.notes : {}
  );
  // The dates decide which copy of a note to keep.
  const notes = savedNotes.filter(isNote).filter((note) => !isNaN(Date.parse(note.updated_at)));

  return {
    practiceHistory,
    quizHistory,
    curriculumChecks,
    notes,
    damagedNoteCount: savedNotes.length - notes.length,
    practiceCount: Object.keys(practiceHistory).length,
    quizCount: Object.keys(quizHistory).length,
    curriculumCheckCount: Object.keys(curriculumChecks).length
  };
}

export function clearAllProgress(): void {
  removeStorage(progressKey(KEYS.practiceHistory));
  removeStorage(progressKey(KEYS.quizHistory));
  removeStorage(progressKey(KEYS.curriculumChecks));
}
