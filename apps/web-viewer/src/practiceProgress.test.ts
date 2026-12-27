import { describe, expect, it } from 'vitest';
import type { practice, quiz } from '@qst/ui/models';
import { summarizePractice } from './practiceProgress';

const items = ['a', 'b', 'c'].map((id) => ({ id })) as quiz.QuizItemDTO[];

function answered(last_correct: boolean): practice.PracticeRecordDTO {
  return { attempts: 2, correct_count: 1, last_correct } as practice.PracticeRecordDTO;
}

describe('summarizePractice', () => {
  it('counts the latest answer to each question', () => {
    expect(summarizePractice(items, { a: answered(true), b: answered(false) })).toEqual({
      total: 3,
      attempted: 2,
      correct: 1
    });
  });

  it("ignores other graphs' answers", () => {
    expect(summarizePractice(items, { elsewhere: answered(true) })).toEqual({
      total: 3,
      attempted: 0,
      correct: 0
    });
  });
});
