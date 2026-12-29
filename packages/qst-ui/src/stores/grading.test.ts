import { describe, expect, it } from 'vitest';
import { evaluateNumericMatch, parseNumericExpression } from './numericGrading';
import { gradePracticeAnswer, initPracticeAnswer } from './practiceGrading';
import { buildSpellingMask, diffSpellingChars } from './spellingGrading';
import type { quiz } from '../models';

describe('numericGrading', () => {
  it('parses numbers, percentages, fractions, and expressions', () => {
    expect(parseNumericExpression('1250.5')).toEqual({
      ok: true,
      value: 1250.5,
      isExpression: false
    });
    expect(parseNumericExpression('1,250.5')).toEqual({
      ok: true,
      value: 1250.5,
      isExpression: true
    });
    expect(parseNumericExpression('3/4')).toEqual({
      ok: true,
      value: 0.75,
      isExpression: true
    });
    expect(parseNumericExpression('25%')).toEqual({
      ok: true,
      value: 0.25,
      isExpression: true
    });
    const expr = parseNumericExpression('2 * pi');
    expect(expr.ok).toBe(true);
    if (expr.ok) {
      expect(expr.value).toBeCloseTo(2 * Math.PI, 8);
    }
  });

  it('rejects malformed inputs cleanly', () => {
    expect(parseNumericExpression('').ok).toBe(false);
    expect(parseNumericExpression('3.1.4').ok).toBe(false);
    expect(parseNumericExpression('1 / 0').ok).toBe(false);
  });

  it('checks absolute, percent, and range tolerances', () => {
    expect(evaluateNumericMatch(3.14, { value: 3.14159, tolerance: 0.01 })).toBe(true);
    expect(evaluateNumericMatch(3.2, { value: 3.14159, tolerance: 0.01 })).toBe(false);
    expect(
      evaluateNumericMatch(104, { value: 100, tolerance: 5, tolerance_type: 'percent' })
    ).toBe(true);
    expect(evaluateNumericMatch(5, { min: 2, max: 10 })).toBe(true);
    expect(evaluateNumericMatch(11, { min: 2, max: 10 })).toBe(false);
  });
});

describe('practiceGrading', () => {
  it('grades multiple_choice and multiple_answers', async () => {
    const mc: quiz.QuizItemDTO = {
      id: 'mc1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'multiple_choice',
      prompt: 'Pick A',
      choices: [
        { id: 'a', text: 'A', correct: true, feedback: 'Nice!' },
        { id: 'b', text: 'B', correct: false }
      ]
    };
    expect(await gradePracticeAnswer(mc, { choiceId: 'a' })).toEqual({
      isCorrect: true,
      feedback: 'Nice!'
    });
    expect((await gradePracticeAnswer(mc, { choiceId: 'b' })).isCorrect).toBe(false);

    const ma: quiz.QuizItemDTO = {
      id: 'ma1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'multiple_answers',
      prompt: 'Pick A & C',
      choices: [
        { id: 'a', text: 'A', correct: true },
        { id: 'b', text: 'B', correct: false },
        { id: 'c', text: 'C', correct: true }
      ]
    };
    expect((await gradePracticeAnswer(ma, { selectedIds: ['a', 'c'] })).isCorrect).toBe(true);
    expect((await gradePracticeAnswer(ma, { selectedIds: ['a'] })).isCorrect).toBe(false);
  });

  it('grades fill_in_the_blank with text, dropdown, and numeric blanks', async () => {
    const card: quiz.QuizItemDTO = {
      id: 'fib1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'fill_in_the_blank',
      prompt: 'Merge sort is [comp] and log2(8) = [val]',
      blanks: {
        comp: { type: 'dropdown', options: ['O(n log n)', 'O(n^2)'], correct: 'O(n log n)' },
        val: { type: 'numeric', value: 3, tolerance: 0 }
      }
    };
    const res = await gradePracticeAnswer(card, {
      blanks: { comp: 'O(n log n)', val: '6/2' },
      inputModes: { val: false }
    });
    expect(res.isCorrect).toBe(true);
    expect(res.blankResults).toEqual({ comp: true, val: true });

    const invalid = await gradePracticeAnswer(card, {
      blanks: { comp: 'O(n log n)', val: '' },
      inputModes: { val: false }
    });
    expect(invalid.validationError).toContain('[val]');
  });

  it('asks for whatever part of an answer is missing', async () => {
    const card = (type: string, fields: Partial<quiz.QuizItemDTO>): quiz.QuizItemDTO => ({
      id: type,
      guide_id: 'G',
      segment: '',
      scope: '',
      type,
      prompt: '',
      ...fields
    });
    const choices = [
      { id: 'a', text: 'A', correct: true },
      { id: 'b', text: 'B', correct: false }
    ];
    const pairs = [
      { prompt: 'DFS', target: 'Stack' },
      { prompt: 'BFS', target: 'Queue' }
    ];
    const blanks = card('fill_in_the_blank', {
      blanks: {
        word: { type: 'text', answers: ['x'] },
        pick: { type: 'dropdown', options: ['p', 'q'], correct: 'p' }
      }
    });
    const cases: [quiz.QuizItemDTO, Record<string, any>, string][] = [
      [card('multiple_choice', { choices }), {}, 'Choose an answer.'],
      [card('true_false', { choices }), {}, 'Choose an answer.'],
      [card('multiple_answers', { choices }), {}, 'Choose at least one answer.'],
      [card('matching', { pairs }), {}, 'Choose a match for each prompt.'],
      [card('matching', { pairs }), { pairs: { DFS: 'Stack', BFS: '' } }, 'Choose a match for each prompt.'],
      [blanks, {}, '[word]: Enter an answer.'],
      [blanks, { blanks: { word: ' ', pick: 'p' } }, '[word]: Enter an answer.'],
      [blanks, { blanks: { word: 'x', pick: '' } }, '[pick]: Choose an option.']
    ];
    for (const [item, given, message] of cases) {
      const res = await gradePracticeAnswer(item, { ...initPracticeAnswer(item), ...given });
      expect(res.validationError).toBe(message);
    }
    const wrong = await gradePracticeAnswer(blanks, { blanks: { word: 'y', pick: 'p' } });
    expect(wrong).toMatchObject({ isCorrect: false, blankResults: { word: false, pick: true } });
    expect(wrong.validationError).toBeUndefined();
  });

  it('grades matching, ordering, and essay items', async () => {
    const matching: quiz.QuizItemDTO = {
      id: 'm1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'matching',
      prompt: 'Match',
      pairs: [
        { prompt: 'DFS', target: 'Stack' },
        { prompt: 'BFS', target: 'Queue' }
      ]
    };
    expect(
      (await gradePracticeAnswer(matching, { pairs: { DFS: 'Stack', BFS: 'Queue' } })).isCorrect
    ).toBe(true);

    const ordering: quiz.QuizItemDTO = {
      id: 'o1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'ordering',
      prompt: 'Order',
      items: ['1', 'n', 'n^2']
    };
    expect((await gradePracticeAnswer(ordering, { items: ['1', 'n', 'n^2'] })).isCorrect).toBe(
      true
    );
    expect((await gradePracticeAnswer(ordering, { items: ['n', '1', 'n^2'] })).isCorrect).toBe(
      false
    );

    const essay: quiz.QuizItemDTO = {
      id: 'e1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'essay',
      prompt: 'Explain DP'
    };
    expect(initPracticeAnswer(essay)).toEqual({ responseText: '', revealed: false });
    expect((await gradePracticeAnswer(essay, { responseText: 'memo' })).selfGraded).toBe(true);
  });

  it('grades symbolic math_expression via Compute Engine', async () => {
    const mathCard: quiz.QuizItemDTO = {
      id: 'math1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'math_expression',
      prompt: 'Expand (x+1)^2',
      math: {
        answers: ['x^2 + 2x + 1'],
        grading_mode: 'equivalent'
      }
    };
    const equiv = await gradePracticeAnswer(mathCard, { latex: '(x+1)^2' });
    expect(equiv.validationError).toBeUndefined();
    expect(equiv.isCorrect).toBe(true);

    const wrong = await gradePracticeAnswer(mathCard, { latex: 'x^2 + 1' });
    expect(wrong.isCorrect).toBe(false);
  });

  it('initializes and grades spelling cards with explicit and auto masks', async () => {
    const spellingCard: quiz.QuizItemDTO = {
      id: 'sp1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'spelling',
      prompt: 'The powerhouse of the cell.',
      spelling: {
        answer: 'mitochondria',
        accepted_answers: ['mitochondrion'],
        mask: 'm_t_ch_ndr_a',
        case_sensitive: false
      }
    };

    const init = initPracticeAnswer(spellingCard);
    expect(init.answerChars.join('')).toBe('mitochondria');
    expect(init.revealed).toEqual([
      true,
      false,
      true,
      false,
      true,
      true,
      false,
      true,
      true,
      true,
      false,
      true
    ]);

    const empty = await gradePracticeAnswer(spellingCard, { rawInput: '   ' });
    expect(empty.validationError).toBeTruthy();

    const exact = await gradePracticeAnswer(spellingCard, { rawInput: '  Mitochondria ' });
    expect(exact.validationError).toBeUndefined();
    expect(exact.isCorrect).toBe(true);

    const alt = await gradePracticeAnswer(spellingCard, { rawInput: 'mitochondrion' });
    expect(alt.isCorrect).toBe(true);

    const wrong = await gradePracticeAnswer(spellingCard, { rawInput: 'mitocondria' });
    expect(wrong.isCorrect).toBe(false);

    const caseSensCard: quiz.QuizItemDTO = {
      id: 'sp2',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'spelling',
      prompt: 'Genetic molecule abbreviation',
      spelling: { answer: 'DNA', case_sensitive: true }
    };
    expect((await gradePracticeAnswer(caseSensCard, { rawInput: 'dna' })).isCorrect).toBe(false);
    expect((await gradePracticeAnswer(caseSensCard, { rawInput: 'DNA' })).isCorrect).toBe(true);
  });

  it('auto-masks spelling phrases while keeping spaces and punctuation visible', () => {
    const mask = buildSpellingMask(
      { answer: 'T-cell receptor', reveal_ratio: 0.4 },
      () => 0.25
    );
    expect(mask.answerChars.join('')).toBe('T-cell receptor');
    expect(mask.revealed[1]).toBe(true);
    expect(mask.revealed[6]).toBe(true);
    const letterStates = mask.answerChars
      .map((ch, idx) => ({ ch, rev: mask.revealed[idx] }))
      .filter((x) => /[A-Za-z]/.test(x.ch));
    expect(letterStates.some((x) => x.rev)).toBe(true);
    expect(letterStates.some((x) => !x.rev)).toBe(true);
  });

  it('computes per-character spelling diffs without cascading after missing letters', () => {
    const tiles = diffSpellingChars('mitocondria', 'mitochondria');
    expect(tiles).toHaveLength(12);
    expect(tiles[5]).toMatchObject({ char: 'h', status: 'missing' });
    expect(tiles[6]).toMatchObject({ char: 'o', status: 'match' });
    expect(tiles[11]).toMatchObject({ char: 'a', status: 'match' });
  });
});
