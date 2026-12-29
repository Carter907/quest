import { describe, expect, it } from 'vitest';
import type { practice } from '../models';
import { buildQuizTree, getQuizStats } from './quizTree';

const record = (quizId: string, itemId: string, last_correct: boolean) => ({
  key: `${quizId}::${itemId}`,
  quiz_id: quizId,
  item_id: itemId,
  attempts: 1,
  correct_count: last_correct ? 1 : 0,
  last_correct,
  last_attempted_at: ''
});

const history: Record<string, practice.QuizPracticeRecordDTO> = Object.fromEntries(
  [
    record('loops', 'old1', true),
    record('loops', 'old2', true),
    record('loops', 'kept', true),
    record('loops', 'missed', false),
    record('loops-2', 'new', true)
  ].map((r) => [r.key, r])
);

describe('getQuizStats', () => {
  it('leaves out answers to questions the quiz no longer has', () => {
    const quiz = { id: 'loops', item_count: 3, item_ids: ['kept', 'missed', 'new'] };
    expect(getQuizStats(quiz, history)).toEqual({ attempted: 2, correct: 1 });
    expect(getQuizStats({ id: 'loops', item_count: 0, item_ids: [] }, history)).toEqual({
      attempted: 0,
      correct: 0
    });
  });

  it('never counts past the length of a quiz that does not list its questions', () => {
    expect(getQuizStats({ id: 'loops', item_count: 2 }, history)).toEqual({
      attempted: 2,
      correct: 2
    });
    expect(getQuizStats({ id: 'loops', item_count: 9 }, history)).toEqual({
      attempted: 4,
      correct: 3
    });
  });
});

describe('buildQuizTree', () => {
  it('adds up only current questions for a folder', () => {
    const quiz = (id: string, item_ids: string[]) => ({
      id,
      title: id,
      description: '',
      folder_path: 'unit',
      tags: [],
      related_guides: [],
      item_count: item_ids.length,
      item_ids
    });
    const { folders } = buildQuizTree([quiz('loops', ['kept']), quiz('loops-2', ['new'])], history);
    expect(folders[0]).toMatchObject({ itemCount: 2, attemptedCount: 2, masteredCount: 2 });
  });
});
