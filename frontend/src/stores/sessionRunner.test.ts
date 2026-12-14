import { autorun, configure } from 'mobx';
import { describe, expect, it } from 'vitest';
import { SessionRunner } from './sessionRunner';
import { quiz } from '../../wailsjs/go/models';

configure({ enforceActions: 'never' });

const deckItems: quiz.QuizItemDTO[] = [
  quiz.QuizItemDTO.createFrom({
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
  }),
  quiz.QuizItemDTO.createFrom({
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
  })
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
});
