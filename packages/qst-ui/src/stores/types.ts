export type RightTab = 'inspector' | 'practice';
export type ViewerRightTab = RightTab | 'notes';
export type CurriculumInspectorTab = 'overview' | 'resources' | 'signoff';
export type PracticeScope = 'guide' | 'subtree' | 'learning_path' | 'tour' | 'graph';
export type WorkspaceMode = 'graph' | 'quizzes' | 'curriculums';
export type GraphCenterView = 'reader' | 'map';
export type ThemeMode = 'dark' | 'light';
export type DeckStatusFilter = 'all' | 'unseen' | 'needs_review';
export type QuizDeckFilter = DeckStatusFilter;
export type SessionStage = 'overview' | 'running' | 'summary';
export type QuizStage = SessionStage;
export type AnchorTiming = 'after_check' | 'always';

export interface PracticeResultState {
  isCorrect: boolean;
  feedback?: string;
  blankResults?: Record<string, boolean>;
  /** Set when the learner asked to see the answer instead of giving one. */
  gaveUp?: boolean;
}

export interface CardSnapshot {
  answer: Record<string, any>;
  checked: boolean;
  result: PracticeResultState | null;
}

export type QuizCardSnapshot = CardSnapshot;

/** Builds the canonical quiz history lookup key matching QuizRecordKey in engine/practice in the qst repository. */
export function getQuizRecordKey(quizId: string, itemId: string): string {
  return `${quizId}::${itemId}`;
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
