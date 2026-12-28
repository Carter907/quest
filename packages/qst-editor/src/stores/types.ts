export {
  getQuizRecordKey,
  shuffleArray,
  type AnchorTiming,
  type CardSnapshot,
  type CurriculumInspectorTab,
  type DeckStatusFilter,
  type GraphCenterView,
  type PracticeResultState,
  type PracticeScope,
  type QuizCardSnapshot,
  type QuizDeckFilter,
  type QuizStage,
  type SessionStage,
  type ThemeMode,
  type WorkspaceMode
} from '@qst/ui/stores/types';

import type { RightTab as BaseRightTab } from '@qst/ui/stores/types';
export type RightTab = BaseRightTab | 'questions';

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

/** Extracts the final directory name from a POSIX or Windows path. */
export function getDirectoryName(dirPath: string): string {
  const trimmed = dirPath.replace(/[/\\]+$/, '');
  if (!trimmed) return dirPath;
  const parts = trimmed.split(/[/\\]/);
  return parts[parts.length - 1] || dirPath;
}

/** Drops the last folder from a POSIX or Windows path. Returns an empty string if nothing would be left. */
export function getParentDirectory(dirPath: string): string {
  const trimmed = dirPath.replace(/[/\\]+$/, '');
  return trimmed.slice(0, Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'), 0));
}
