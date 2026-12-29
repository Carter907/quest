import { autorun, configure } from 'mobx';
import { describe, expect, it } from 'vitest';
import { SessionRunner } from './sessionRunner';
import type { quiz } from '../models';

configure({ enforceActions: 'never' });

const deckItems: quiz.QuizItemDTO[] = [
  {
    id: 'c1',
    guide_id: 'G1',
    segment: '1-5',
    scope: 'lesson',
    type: 'multiple_choice',
    prompt: 'Q1',
    choices: [
      { id: 'a', text: 'Right', correct: true },
      { id: 'b', text: 'Wrong', correct: false }
    ]
  },
  {
    id: 'c2',
    guide_id: 'G1',
    segment: '1-5',
    scope: 'lesson',
    type: 'multiple_choice',
    prompt: 'Q2',
    choices: [
      { id: 'a', text: 'Right', correct: true },
      { id: 'b', text: 'Wrong', correct: false }
    ]
  }
];

describe('SessionRunner (MobX)', () => {
  it('notifies MobX observers across run lifecycle, scoring, navigation, and retryMissed', async () => {
    const runner = new SessionRunner();
    const observedStages: string[] = [];
    const dispose = autorun(() => {
      observedStages.push(`${runner.stage}:${runner.index}:${runner.checked}`);
    });

    try {
      expect(runner.startRun(deckItems)).toBe(true);
      expect(runner.stage).toBe('running');
      expect(runner.currentCard?.id).toBe('c1');

      // Submit correct answer for c1
      runner.answer.choiceId = 'a';
      const out1 = await runner.submitAnswer();
      expect(out1.kind).toBe('recorded');
      expect(runner.checked).toBe(true);
      expect(runner.sessionScore).toEqual({ correct: 1, total: 1 });

      // Advance to c2 and submit wrong answer
      expect(runner.nextCard()).toBe(true);
      expect(runner.index).toBe(1);
      expect(runner.checked).toBe(false);
      runner.answer.choiceId = 'b';
      const out2 = await runner.submitAnswer();
      expect(out2.kind).toBe('recorded');
      expect(runner.sessionScore).toEqual({ correct: 1, total: 2 });
      expect(runner.missedIds).toEqual(['c2']);

      // Navigate back to c1 and verify snapshot restoration
      expect(runner.prevCard()).toBe(true);
      expect(runner.index).toBe(0);
      expect(runner.checked).toBe(true);
      expect(runner.result?.isCorrect).toBe(true);

      // Advance to c2, confirm end of deck, then finish to summary
      expect(runner.nextCard()).toBe(true);
      expect(runner.nextCard()).toBe(false);
      runner.finishRun();
      expect(runner.stage).toBe('summary');

      // Retry missed should only include c2
      expect(runner.retryMissed()).toBe(true);
      expect(runner.stage).toBe('running');
      expect(runner.deck.map((c) => c.id)).toEqual(['c2']);

      expect(observedStages.length).toBeGreaterThan(4);
    } finally {
      dispose();
    }
  });

  it('shows the answer to a learner who gives up, and counts it as incorrect', async () => {
    const runner = new SessionRunner();
    const [first, second] = deckItems;
    const explained = {
      ...first,
      feedback: 'General',
      choices: [
        { id: 'a', text: 'Right', correct: true, feedback: 'Why it is right' },
        { id: 'b', text: 'Wrong', correct: false, feedback: 'Why it is wrong' }
      ]
    };
    runner.startRun([explained, second]);
    runner.answer.choiceId = 'b';
    expect(runner.giveUp()?.id).toBe('c1');
    expect(runner.checked).toBe(true);
    expect(runner.result).toEqual({ isCorrect: false, feedback: 'Why it is right', gaveUp: true });
    expect(runner.sessionScore).toEqual({ correct: 0, total: 1 });
    expect(runner.missedIds).toEqual(['c1']);

    // Neither giving up twice nor answering afterwards counts again.
    expect(runner.giveUp()).toBeNull();
    expect((await runner.submitAnswer()).kind).toBe('noop');
    expect(runner.sessionScore.total).toBe(1);

    runner.nextCard();
    expect(runner.result).toBeNull();
    runner.prevCard();
    expect(runner.result?.gaveUp).toBe(true);
  });

  it('ignores an answer still being graded when the learner gives up', async () => {
    const runner = new SessionRunner();
    runner.startRun(deckItems);
    runner.answer.choiceId = 'a';
    const grading = runner.submitAnswer();
    runner.giveUp();
    expect((await grading).kind).toBe('noop');
    expect(runner.sessionScore).toEqual({ correct: 0, total: 1 });
  });

  it('keeps a question open when nothing was chosen', async () => {
    const runner = new SessionRunner();
    runner.startRun(deckItems);
    expect(await runner.submitAnswer()).toEqual({ kind: 'invalid', error: 'Choose an answer.' });
    expect(runner.checked).toBe(false);
    expect(runner.answer.validationError).toBe('Choose an answer.');
    expect(runner.sessionScore.total).toBe(0);

    press(runner, '1');
    expect(runner.answer.validationError).toBe('');
    expect((await runner.submitAnswer()).kind).toBe('recorded');
  });

  it('checks on Enter, unless Enter should press the focused choice', () => {
    const runner = new SessionRunner();
    runner.startRun(deckItems);
    const choice = { tagName: 'BUTTON', classList: { contains: () => true } };
    expect(press(runner, 'Enter')).toBe(1);
    expect(press(runner, 'Enter', choice)).toBe(0);
    runner.answer.choiceId = 'a';
    expect(press(runner, 'Enter', choice)).toBe(1);
  });
});

/** Presses a key on the page or on an element, and returns how many answers that submitted. */
function press(runner: SessionRunner, key: string, target: object | null = null): number {
  let submitted = 0;
  runner.handleStudyKeydown({ key, target, preventDefault() {} } as unknown as KeyboardEvent, {
    onSubmit: () => submitted++,
    onAdvance() {},
    onPrev() {}
  });
  return submitted;
}
