import { describe, expect, it } from 'vitest';
import { evaluateNumericMatch, parseNumericExpression } from './numericGrading';
import { gradePracticeAnswer, initPracticeAnswer } from './practiceGrading';
import { quiz } from '../../wailsjs/go/models';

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
    const mc = quiz.QuizItemDTO.createFrom({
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
    });
    expect(await gradePracticeAnswer(mc, { choiceId: 'a' })).toEqual({
      isCorrect: true,
      feedback: 'Nice!'
    });
    expect((await gradePracticeAnswer(mc, { choiceId: 'b' })).isCorrect).toBe(false);

    const ma = quiz.QuizItemDTO.createFrom({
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
    });
    expect((await gradePracticeAnswer(ma, { selectedIds: ['a', 'c'] })).isCorrect).toBe(true);
    expect((await gradePracticeAnswer(ma, { selectedIds: ['a'] })).isCorrect).toBe(false);
  });

  it('grades fill_in_the_blank with text, dropdown, and numeric blanks', async () => {
    const card = quiz.QuizItemDTO.createFrom({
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
    });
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

  it('grades matching, ordering, and essay items', async () => {
    const matching = quiz.QuizItemDTO.createFrom({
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
    });
    expect(
      (await gradePracticeAnswer(matching, { pairs: { DFS: 'Stack', BFS: 'Queue' } })).isCorrect
    ).toBe(true);

    const ordering = quiz.QuizItemDTO.createFrom({
      id: 'o1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'ordering',
      prompt: 'Order',
      items: ['1', 'n', 'n^2']
    });
    expect((await gradePracticeAnswer(ordering, { items: ['1', 'n', 'n^2'] })).isCorrect).toBe(
      true
    );
    expect((await gradePracticeAnswer(ordering, { items: ['n', '1', 'n^2'] })).isCorrect).toBe(
      false
    );

    const essay = quiz.QuizItemDTO.createFrom({
      id: 'e1',
      guide_id: 'G',
      segment: '1-5',
      scope: 'lesson',
      type: 'essay',
      prompt: 'Explain DP'
    });
    expect(initPracticeAnswer(essay)).toEqual({ responseText: '', revealed: false });
    expect((await gradePracticeAnswer(essay, { responseText: 'memo' })).selfGraded).toBe(true);
  });

  it('grades symbolic math_expression via Compute Engine', async () => {
    const mathCard = quiz.QuizItemDTO.createFrom({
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
    });
    const equiv = await gradePracticeAnswer(mathCard, { latex: '(x+1)^2' });
    expect(equiv.validationError).toBeUndefined();
    expect(equiv.isCorrect).toBe(true);

    const wrong = await gradePracticeAnswer(mathCard, { latex: 'x^2 + 1' });
    expect(wrong.isCorrect).toBe(false);
  });
});
