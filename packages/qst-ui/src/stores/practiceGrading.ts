import type { quiz } from '../models';
import { shuffleArray } from './types';
import { evaluateNumericMatch, parseNumericExpression } from './numericGrading';
import { evaluateLatexToNumber, gradeMathExpression } from './mathGrading';
import { buildSpellingMask, gradeSpellingAnswer } from './spellingGrading';

export interface GradeResult {
  isCorrect: boolean;
  feedback: string;
  selfGraded?: boolean;
  validationError?: string;
  blankResults?: Record<string, boolean>;
}

/**
 * Initializes the interactive answer state for a practice card, shuffling
 * choices, dropdown options, matching targets, or ordering items as needed.
 */
export function initPracticeAnswer(card: quiz.QuizItemDTO): Record<string, any> {
  const qType = card.type || 'multiple_choice';

  if (qType === 'multiple_choice') {
    return {
      choiceId: '',
      choices: shuffleArray(card.choices || []),
      validationError: ''
    };
  }
  if (qType === 'true_false') {
    return {
      choiceId: '',
      choices: [...(card.choices || [])],
      validationError: ''
    };
  }
  if (qType === 'multiple_answers') {
    return {
      selectedIds: [],
      choices: shuffleArray(card.choices || []),
      validationError: ''
    };
  }
  if (qType === 'fill_in_the_blank') {
    const blanksAns: Record<string, string> = {};
    const dropdownOptions: Record<string, string[]> = {};
    const inputModes: Record<string, boolean> = {};
    if (card.blanks) {
      for (const [tok, def] of Object.entries(card.blanks)) {
        blanksAns[tok] = '';
        inputModes[tok] = false;
        if (def && def.type === 'dropdown' && def.options) {
          dropdownOptions[tok] = shuffleArray(def.options);
        }
      }
    }
    return { blanks: blanksAns, dropdownOptions, inputModes, validationError: '' };
  }
  if (qType === 'numerical') {
    return { rawInput: '', useMathLive: false, validationError: '' };
  }
  if (qType === 'math_expression') {
    return { latex: '', rawMode: false, validationError: '' };
  }
  if (qType === 'spelling') {
    const maskState = buildSpellingMask(card.spelling);
    return {
      rawInput: '',
      answerChars: maskState.answerChars,
      revealed: maskState.revealed,
      validationError: ''
    };
  }
  if (qType === 'matching') {
    const pairsAns: Record<string, string> = {};
    const targetSet = new Set<string>();
    if (card.pairs) {
      for (const p of card.pairs) {
        pairsAns[p.prompt] = '';
        if (p.target) targetSet.add(p.target);
      }
    }
    if (card.distractors) {
      for (const d of card.distractors) {
        if (d) targetSet.add(d);
      }
    }
    return {
      pairs: pairsAns,
      targets: shuffleArray(Array.from(targetSet)),
      validationError: ''
    };
  }
  if (qType === 'ordering') {
    return { items: card.items ? shuffleArray(card.items) : [] };
  }
  if (qType === 'essay') {
    return { responseText: '', revealed: false };
  }
  return {};
}

async function resolveNumericInput(
  raw: string,
  preferLatex: boolean
): Promise<{ ok: true; value: number } | { ok: false; error: string }> {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a numeric value or expression.' };
  }
  if (preferLatex || trimmed.includes('\\')) {
    const latexRes = await evaluateLatexToNumber(trimmed);
    if (latexRes.ok) return { ok: true, value: latexRes.value };
    // Fall back to plain expression parser if user typed plain syntax like "pi/4" or "25%"
    const plainFallback = parseNumericExpression(trimmed);
    if (plainFallback.ok) return { ok: true, value: plainFallback.value };
    return { ok: false, error: latexRes.error };
  }
  const plainRes = parseNumericExpression(trimmed);
  if (plainRes.ok) return { ok: true, value: plainRes.value };
  return { ok: false, error: plainRes.error };
}

/** Says what a learner still has to choose. Typed answers are checked as they are parsed. */
function findMissingAnswer(
  qType: string,
  card: quiz.QuizItemDTO,
  answer: Record<string, any>
): string | undefined {
  if (qType === 'multiple_choice' || qType === 'true_false') {
    return answer.choiceId ? undefined : 'Choose an answer.';
  }
  if (qType === 'multiple_answers') {
    return answer.selectedIds?.length ? undefined : 'Choose at least one answer.';
  }
  if (qType === 'matching') {
    const complete = (card.pairs || []).every((p) => answer.pairs?.[p.prompt]);
    return complete ? undefined : 'Choose a match for each prompt.';
  }
  return undefined;
}

/**
 * Grades a user's answer against a practice card.
 * Returns `{ selfGraded: true }` for essay items so the caller can reveal the rubric.
 * Returns `{ validationError }` when any part of the answer is missing, or a numeric or symbolic math
 * input is invalid, so the caller can display an inline warning without burning an attempt.
 */
export async function gradePracticeAnswer(
  card: quiz.QuizItemDTO,
  answer: Record<string, any>
): Promise<GradeResult> {
  const qType = card.type || 'multiple_choice';
  let isCorrect = false;
  let feedback = card.feedback || '';

  const missing = findMissingAnswer(qType, card, answer);
  if (missing) {
    return { isCorrect: false, feedback: '', validationError: missing };
  }

  if (qType === 'multiple_choice' || qType === 'true_false') {
    const matchingChoice = (card.choices || []).find(c => c.id === answer.choiceId);
    isCorrect = matchingChoice ? matchingChoice.correct : false;
    if (matchingChoice?.feedback) {
      feedback = matchingChoice.feedback;
    }
  } else if (qType === 'multiple_answers') {
    const selected = new Set<string>(answer.selectedIds || []);
    const allChoices = card.choices || [];
    const correctIds = allChoices.filter(c => c.correct).map(c => c.id);
    const incorrectIds = allChoices.filter(c => !c.correct).map(c => c.id);
    isCorrect = correctIds.every(id => selected.has(id)) && incorrectIds.every(id => !selected.has(id));
  } else if (qType === 'numerical') {
    const parsed = await resolveNumericInput(answer.rawInput || '', Boolean(answer.useMathLive));
    if (!parsed.ok) {
      return {
        isCorrect: false,
        feedback: '',
        validationError: parsed.error
      };
    }
    isCorrect = evaluateNumericMatch(parsed.value, card.numeric);
    return { isCorrect, feedback };
  } else if (qType === 'math_expression') {
    const res = await gradeMathExpression(answer.latex || '', card.math);
    if (!res.ok) {
      return {
        isCorrect: false,
        feedback: '',
        validationError: res.error
      };
    }
    return { isCorrect: res.isCorrect, feedback };
  } else if (qType === 'spelling') {
    const res = gradeSpellingAnswer(answer.rawInput || '', card.spelling);
    if (!res.ok) {
      return {
        isCorrect: false,
        feedback: '',
        validationError: res.error
      };
    }
    return { isCorrect: res.isCorrect, feedback };
  } else if (qType === 'fill_in_the_blank') {
    const userBlanks = answer.blanks || {};
    const inputModes = answer.inputModes || {};
    const cardBlanks = card.blanks || {};
    const entries = Object.entries(cardBlanks);
    const blankResults: Record<string, boolean> = {};
    const resolvedNumeric: Record<string, number> = {};
    const resolvedMath: Record<string, boolean> = {};

    // Validate every blank first so a missing answer or syntax typo does not burn an attempt
    for (const [tok, def] of entries) {
      const rawVal = userBlanks[tok] || '';
      if (def.type === 'numeric') {
        const parsed = await resolveNumericInput(rawVal, Boolean(inputModes[tok]));
        if (!parsed.ok) {
          return {
            isCorrect: false,
            feedback: '',
            validationError: `[${tok}]: ${parsed.error}`
          };
        }
        resolvedNumeric[tok] = parsed.value;
      } else if (def.type === 'math') {
        const res = await gradeMathExpression(rawVal, def);
        if (!res.ok) {
          return {
            isCorrect: false,
            feedback: '',
            validationError: `[${tok}]: ${res.error}`
          };
        }
        resolvedMath[tok] = res.isCorrect;
      } else if (!rawVal.trim()) {
        return {
          isCorrect: false,
          feedback: '',
          validationError: `[${tok}]: ${def.type === 'dropdown' ? 'Choose an option.' : 'Enter an answer.'}`
        };
      }
    }

    for (const [tok, def] of entries) {
      const rawVal = userBlanks[tok] || '';
      if (def.type === 'dropdown') {
        blankResults[tok] = rawVal.trim().toLowerCase() === (def.correct || '').trim().toLowerCase();
      } else if (def.type === 'numeric') {
        blankResults[tok] = evaluateNumericMatch(resolvedNumeric[tok], def);
      } else if (def.type === 'math') {
        blankResults[tok] = Boolean(resolvedMath[tok]);
      } else {
        const userVal = rawVal.trim().toLowerCase();
        blankResults[tok] = (def.answers || []).some(a => a.trim().toLowerCase() === userVal);
      }
    }

    isCorrect = entries.length > 0 && Object.values(blankResults).every(Boolean);
    return { isCorrect, feedback, blankResults };
  } else if (qType === 'matching') {
    const userPairs = answer.pairs || {};
    const cardPairs = card.pairs || [];
    isCorrect = cardPairs.length > 0 && cardPairs.every(p => userPairs[p.prompt] === p.target);
  } else if (qType === 'ordering') {
    const userItems = answer.items || [];
    const cardItems = card.items || [];
    isCorrect =
      userItems.length === cardItems.length &&
      userItems.every((item: string, idx: number) => item === cardItems[idx]);
  } else if (qType === 'essay') {
    return { isCorrect: false, feedback, selfGraded: true };
  }

  return { isCorrect, feedback };
}
