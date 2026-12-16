export type RightTab = 'inspector' | 'questions' | 'practice';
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
}

export interface CardSnapshot {
  answer: Record<string, any>;
  checked: boolean;
  result: PracticeResultState | null;
}

export type QuizCardSnapshot = CardSnapshot;

/** Builds the canonical quiz history lookup key matching internal/practice.QuizRecordKey. */
export function getQuizRecordKey(quizId: string, itemId: string): string {
  return `${quizId}::${itemId}`;
}

export interface EditableChoice {
  id: string;
  text: string;
  correct: boolean;
  feedback: string;
}

export type NumericMode = 'value' | 'range';
export type NumericToleranceType = 'absolute' | 'percent';

export interface EditableNumericSpec {
  mode: NumericMode;
  value: string;
  tolerance: string;
  toleranceType: NumericToleranceType;
  min: string;
  max: string;
  unit: string;
  displayAnswer: string;
}

export function defaultNumericSpec(): EditableNumericSpec {
  return {
    mode: 'value',
    value: '',
    tolerance: '',
    toleranceType: 'absolute',
    min: '',
    max: '',
    unit: '',
    displayAnswer: ''
  };
}

export type MathGradingMode = 'equivalent' | 'exact';

export interface EditableMathSpec {
  answers: string[];
  gradingMode: MathGradingMode;
  variables: string;
}

export function defaultMathSpec(): EditableMathSpec {
  return {
    answers: [''],
    gradingMode: 'equivalent',
    variables: ''
  };
}

export interface EditableSpellingSpec {
  answer: string;
  acceptedAnswers: string[];
  mask: string;
  revealRatio: string;
  caseSensitive: boolean;
}

export function defaultSpellingSpec(): EditableSpellingSpec {
  return {
    answer: '',
    acceptedAnswers: [],
    mask: '',
    revealRatio: '',
    caseSensitive: false
  };
}

export interface EditableBlank {
  token: string;
  type: 'text' | 'dropdown' | 'numeric' | 'math';
  answers: string[];
  options: string[];
  correct: string;
  numeric: EditableNumericSpec;
  math: EditableMathSpec;
}

export function defaultBlank(token = 'b1'): EditableBlank {
  return {
    token,
    type: 'text',
    answers: [''],
    options: ['', ''],
    correct: '',
    numeric: defaultNumericSpec(),
    math: defaultMathSpec()
  };
}

export interface EditablePair {
  prompt: string;
  target: string;
}

export interface BuilderNotice {
  type: 'info' | 'error' | 'success';
  text: string;
}

export function defaultChoices(): EditableChoice[] {
  return [
    { id: 'c1', text: '', correct: true, feedback: '' },
    { id: 'c2', text: '', correct: false, feedback: '' },
    { id: 'c3', text: '', correct: false, feedback: '' }
  ];
}

export function defaultTrueFalseChoices(): EditableChoice[] {
  return [
    { id: 'c1', text: 'True', correct: true, feedback: '' },
    { id: 'c2', text: 'False', correct: false, feedback: '' }
  ];
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Extracts the final directory name from a POSIX or Windows path. */
export function getDirectoryName(dirPath: string): string {
  const trimmed = dirPath.replace(/[/\\]+$/, '');
  if (!trimmed) return dirPath;
  const parts = trimmed.split(/[/\\]/);
  return parts[parts.length - 1] || dirPath;
}
