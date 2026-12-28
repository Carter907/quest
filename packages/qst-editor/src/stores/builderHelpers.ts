import type { graph, quiz } from '../models';
import type {
  EditableBlank,
  EditableChoice,
  EditableMathSpec,
  EditableNumericSpec,
  EditablePair,
  EditableSpellingSpec
} from './types';
import { parseNumericExpression } from '@qst/ui/stores/numericGrading';
import { stripMathDelimiters } from '@qst/ui/stores/mathGrading';

export interface BuilderFormSnapshot {
  editingItemId: string | null;
  itemTitle: string;
  itemPrompt: string;
  itemType: string;
  itemChoices: EditableChoice[];
  itemBlanks: EditableBlank[];
  itemNumeric: EditableNumericSpec;
  itemMath: EditableMathSpec;
  itemSpelling?: EditableSpellingSpec;
  itemPairs: EditablePair[];
  itemDistractors: string[];
  itemOrderItems: string[];
  itemTopLabel: string;
  itemBottomLabel: string;
  itemSolution: string;
}

export type BuildQuizItemResult =
  | { ok: true; item: quiz.QuizItemDTO }
  | { ok: false; error: string };

type BuildSpecResult =
  | { ok: true; spec: Record<string, any> }
  | { ok: false; error: string };

export function buildMathSpecPayload(
  form: EditableMathSpec,
  contextLabel: string
): BuildSpecResult {
  const cleanedAnswers = form.answers
    .map(a => stripMathDelimiters(a))
    .filter(a => a !== '');

  if (cleanedAnswers.length === 0) {
    return { ok: false, error: `${contextLabel}: provide at least one expected math expression.` };
  }

  const spec: Record<string, any> = {
    grading_mode: form.gradingMode === 'exact' ? 'exact' : 'equivalent'
  };

  if (cleanedAnswers.length === 1) {
    spec.answer = cleanedAnswers[0];
  } else {
    spec.answers = cleanedAnswers;
  }

  const vars = (form.variables || '')
    .split(',')
    .map(v => v.trim())
    .filter(v => v !== '');
  if (vars.length > 0) {
    spec.variables = Array.from(new Set(vars));
  }

  return { ok: true, spec };
}

export function buildNumericSpecPayload(
  form: EditableNumericSpec,
  contextLabel: string
): BuildSpecResult {
  const unit = (form.unit || '').trim();
  const displayAnswer = (form.displayAnswer || '').trim();
  const spec: Record<string, any> = {};

  if (form.mode === 'range') {
    const parsedMin = parseNumericExpression(form.min);
    if (!parsedMin.ok) {
      return { ok: false, error: `${contextLabel}: invalid minimum value (${parsedMin.error})` };
    }
    const parsedMax = parseNumericExpression(form.max);
    if (!parsedMax.ok) {
      return { ok: false, error: `${contextLabel}: invalid maximum value (${parsedMax.error})` };
    }
    if (parsedMin.value > parsedMax.value) {
      return { ok: false, error: `${contextLabel}: minimum cannot be greater than maximum.` };
    }
    spec.min = parsedMin.value;
    spec.max = parsedMax.value;
  } else {
    const parsedVal = parseNumericExpression(form.value);
    if (!parsedVal.ok) {
      return { ok: false, error: `${contextLabel}: invalid target value (${parsedVal.error})` };
    }
    spec.value = parsedVal.value;

    const tolRaw = (form.tolerance || '').trim();
    if (tolRaw !== '') {
      const parsedTol = parseNumericExpression(tolRaw);
      if (!parsedTol.ok) {
        return { ok: false, error: `${contextLabel}: invalid tolerance (${parsedTol.error})` };
      }
      if (parsedTol.value < 0) {
        return { ok: false, error: `${contextLabel}: tolerance cannot be negative.` };
      }
      spec.tolerance = parsedTol.value;
      spec.tolerance_type = form.toleranceType === 'percent' ? 'percent' : 'absolute';
    } else if (form.toleranceType === 'percent') {
      return { ok: false, error: `${contextLabel}: percent tolerance requires a tolerance number.` };
    }
  }

  if (unit) {
    spec.unit = unit;
  }
  if (displayAnswer) {
    spec.display_answer = displayAnswer;
  }

  return { ok: true, spec };
}

export function buildSpellingSpecPayload(
  form: EditableSpellingSpec,
  contextLabel: string
): BuildSpecResult {
  const answer = (form.answer || '').trim();
  if (!answer) {
    return { ok: false, error: `${contextLabel}: provide a target word or phrase.` };
  }

  const spec: Record<string, any> = { answer };

  if (form.caseSensitive) {
    spec.case_sensitive = true;
  }

  const normKey = (s: string) => (form.caseSensitive ? s : s.toLowerCase());
  const seen = new Set<string>([normKey(answer)]);
  const accepted: string[] = [];
  for (const rawAlt of form.acceptedAnswers || []) {
    const t = rawAlt.trim();
    if (!t) continue;
    const k = normKey(t);
    if (seen.has(k)) continue;
    seen.add(k);
    accepted.push(t);
  }
  if (accepted.length > 0) {
    spec.accepted_answers = accepted;
  }

  const mask = (form.mask || '').trim();
  if (mask) {
    const answerChars = Array.from(answer);
    const maskChars = Array.from(mask);
    if (maskChars.length !== answerChars.length) {
      return {
        ok: false,
        error: `${contextLabel}: mask length (${maskChars.length}) must match answer length (${answerChars.length}).`
      };
    }
    let hiddenCount = 0;
    for (let i = 0; i < maskChars.length; i++) {
      if (maskChars[i] === '_') {
        hiddenCount++;
        continue;
      }
      if (maskChars[i].toLowerCase() !== answerChars[i].toLowerCase()) {
        return {
          ok: false,
          error: `${contextLabel}: mask character "${maskChars[i]}" at position ${i + 1} does not match "${answerChars[i]}".`
        };
      }
    }
    if (hiddenCount === 0) {
      return { ok: false, error: `${contextLabel}: mask must hide at least one character with '_'.` };
    }
    spec.mask = mask;
  }

  const ratioRaw = (form.revealRatio || '').trim();
  if (ratioRaw !== '') {
    const ratio = Number(ratioRaw);
    if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) {
      return {
        ok: false,
        error: `${contextLabel}: reveal ratio must be a number strictly between 0 and 1.`
      };
    }
    spec.reveal_ratio = ratio;
  }

  return { ok: true, spec };
}

/** Question types whose form has a box for the solution. */
const TYPES_WITH_SOLUTION_BOX = ['numerical', 'math_expression', 'spelling', 'essay'];

/**
 * Validates the question builder form state and constructs a QuizItemDTO payload. Fields that the form doesn't show
 * are kept from `original`, the question being edited, or null for a new one.
 */
export function buildQuizItemPayload(
  guide: graph.GuideDetailDTO,
  segment: string,
  form: BuilderFormSnapshot,
  original: quiz.QuizItemDTO | null = null
): BuildQuizItemResult {
  const trimmedPrompt = form.itemPrompt.trim();
  if (!trimmedPrompt) {
    return { ok: false, error: 'Question prompt cannot be empty.' };
  }

  const idToUse =
    form.editingItemId || `Q_${guide.id.toUpperCase()}_${Date.now().toString().slice(-4)}`;

  const newItem: quiz.QuizItemDTO = {
    id: idToUse,
    title: form.itemTitle.trim() || `${guide.id} (${segment})`,
    guide_id: guide.id,
    segment,
    scope: original ? original.scope : guide.scope,
    type: form.itemType,
    points: original?.points,
    prompt: trimmedPrompt,
    feedback: original?.feedback,
    solution: TYPES_WITH_SOLUTION_BOX.includes(form.itemType)
      ? form.itemSolution.trim() || undefined
      : original?.solution,
    created_at: original ? original.created_at : new Date().toISOString()
  };

  if (
    form.itemType === 'multiple_choice' ||
    form.itemType === 'true_false' ||
    form.itemType === 'multiple_answers'
  ) {
    const nonEmptyChoices = form.itemChoices.filter(c => c.text.trim() !== '');
    if (nonEmptyChoices.length < 2) {
      return { ok: false, error: 'Please provide at least 2 non-empty answer choices.' };
    }
    if (!nonEmptyChoices.some(c => c.correct)) {
      return { ok: false, error: 'Please mark at least one choice as correct.' };
    }
    newItem.choices = nonEmptyChoices.map((c, idx) => ({
      id: `c${idx + 1}`,
      text: c.text.trim(),
      correct: c.correct,
      feedback: c.feedback ? c.feedback.trim() : ''
    }));
  } else if (form.itemType === 'fill_in_the_blank') {
    const blanksMap: Record<string, any> = {};
    for (const b of form.itemBlanks) {
      const tok = b.token.trim();
      if (!tok) continue;
      if (b.type === 'dropdown') {
        const opts = b.options.map(o => o.trim()).filter(o => o !== '');
        if (opts.length < 2) {
          return { ok: false, error: `Dropdown [${tok}] requires at least 2 non-empty options.` };
        }
        if (!b.correct || !opts.includes(b.correct)) {
          return { ok: false, error: `Dropdown [${tok}] must have one of its options selected as correct.` };
        }
        blanksMap[tok] = { type: 'dropdown', options: opts, correct: b.correct };
      } else if (b.type === 'numeric') {
        const builtSpec = buildNumericSpecPayload(b.numeric, `Numeric blank [${tok}]`);
        if (!builtSpec.ok) {
          return { ok: false, error: builtSpec.error };
        }
        blanksMap[tok] = { type: 'numeric', ...builtSpec.spec };
      } else if (b.type === 'math') {
        const builtSpec = buildMathSpecPayload(b.math, `Math blank [${tok}]`);
        if (!builtSpec.ok) {
          return { ok: false, error: builtSpec.error };
        }
        blanksMap[tok] = { type: 'math', ...builtSpec.spec };
      } else {
        const answers = b.answers.map(a => a.trim()).filter(a => a !== '');
        if (answers.length === 0) {
          return { ok: false, error: `Blank [${tok}] requires at least one acceptable answer string.` };
        }
        blanksMap[tok] = { type: 'text', answers };
      }
    }
    if (Object.keys(blanksMap).length === 0) {
      return { ok: false, error: 'Fill-in-the-blank requires at least one blank definition (e.g. [b1]).' };
    }
    newItem.blanks = blanksMap;
  } else if (form.itemType === 'numerical') {
    const builtSpec = buildNumericSpecPayload(form.itemNumeric, 'Numerical answer');
    if (!builtSpec.ok) {
      return { ok: false, error: builtSpec.error };
    }
    newItem.numeric = builtSpec.spec as quiz.NumericSpecDTO;
  } else if (form.itemType === 'math_expression') {
    const builtSpec = buildMathSpecPayload(form.itemMath, 'Math expression');
    if (!builtSpec.ok) {
      return { ok: false, error: builtSpec.error };
    }
    newItem.math = builtSpec.spec as quiz.MathSpecDTO;
  } else if (form.itemType === 'spelling') {
    if (!form.itemSpelling) {
      return { ok: false, error: 'Spelling question requires a target word or phrase.' };
    }
    const builtSpec = buildSpellingSpecPayload(form.itemSpelling, 'Spelling');
    if (!builtSpec.ok) {
      return { ok: false, error: builtSpec.error };
    }
    newItem.spelling = {
      ...(builtSpec.spec as quiz.SpellingSpecDTO),
      hint: original?.spelling?.hint
    };
  } else if (form.itemType === 'matching') {
    const cleanPairs = form.itemPairs
      .map(p => ({ prompt: p.prompt.trim(), target: p.target.trim() }))
      .filter(p => p.prompt !== '' && p.target !== '');
    if (cleanPairs.length < 2) {
      return { ok: false, error: 'Matching questions require at least 2 complete pairs.' };
    }
    newItem.pairs = cleanPairs;
    newItem.distractors = form.itemDistractors.map(d => d.trim()).filter(d => d !== '');
  } else if (form.itemType === 'ordering') {
    const cleanItems = form.itemOrderItems.map(i => i.trim()).filter(i => i !== '');
    if (cleanItems.length < 2) {
      return { ok: false, error: 'Ordering questions require at least 2 non-empty sequence items.' };
    }
    newItem.items = cleanItems;
    newItem.top_label = form.itemTopLabel.trim();
    newItem.bottom_label = form.itemBottomLabel.trim();
  }

  return { ok: true, item: newItem };
}
