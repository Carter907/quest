import { describe, expect, it } from 'vitest';
import {
  buildPracticeDeck,
  computeLearningPath,
  computeSubtreePath,
  filterItemsByScopes
} from './graphAlgo';
import { parseProgressBackup, serializeProgressBackup } from '../storage';
import type { graph, practice, quiz } from '../models';

const sampleGuides: graph.GuideSummaryDTO[] = [
  {
    id: 'Defs',
    scope: 'definition',
    line_count: 10,
    prerequisites: [],
    sub_guides: []
  },
  {
    id: 'Desc',
    scope: 'description',
    line_count: 20,
    prerequisites: [],
    sub_guides: [{ guide: 'Defs', segment: '1-5' }]
  },
  {
    id: 'LessonA',
    scope: 'lesson',
    line_count: 30,
    prerequisites: [],
    sub_guides: [{ guide: 'Desc', segment: '1-10' }]
  },
  {
    id: 'LessonB',
    scope: 'lesson',
    line_count: 30,
    prerequisites: ['LessonA'],
    sub_guides: []
  }
];

const sampleGraph: graph.GraphDTO = {
  title: 'Test Graph',
  description: '',
  scopes: ['definition', 'description', 'lesson'],
  guides: sampleGuides,
  tours: [{ name: 'Core', guides: ['LessonA', 'LessonB'] }]
};

const sampleItems: quiz.QuizItemDTO[] = [
  { id: 'q1', guide_id: 'Defs', segment: '1-5', scope: '', type: 'multiple_choice', prompt: 'P1' },
  { id: 'q2', guide_id: 'Desc', segment: '1-5', scope: '', type: 'multiple_choice', prompt: 'P2' },
  { id: 'q3', guide_id: 'LessonA', segment: '1-5', scope: 'lesson', type: 'multiple_choice', prompt: 'P3' },
  { id: 'q4', guide_id: 'LessonB', segment: '1-5', scope: '', type: 'multiple_choice', prompt: 'P4' }
];

describe('graphAlgo', () => {
  it('computes prerequisite learning path in topological order', () => {
    expect(computeLearningPath('LessonB', sampleGuides)).toEqual(['LessonA', 'LessonB']);
  });

  it('handles cycles without infinite recursion', () => {
    const cyclic: graph.GuideSummaryDTO[] = [
      { id: 'A', scope: 'lesson', line_count: 5, prerequisites: ['B'], sub_guides: [] },
      { id: 'B', scope: 'lesson', line_count: 5, prerequisites: ['A'], sub_guides: [] }
    ];
    expect(computeLearningPath('A', cyclic)).toEqual(['B', 'A']);
  });

  it('computes recursive subtree path bottom-up', () => {
    expect(computeSubtreePath('LessonA', sampleGuides)).toEqual(['Defs', 'Desc', 'LessonA']);
  });

  it('filters items by effective scope (item.scope fallback to guide.scope)', () => {
    const filtered = filterItemsByScopes(sampleItems, ['definition', 'lesson'], sampleGuides);
    expect(filtered.map((i) => i.id)).toEqual(['q1', 'q3', 'q4']);
  });

  it('builds practice decks for guide, subtree, learning_path, tour, and graph scopes', () => {
    expect(
      buildPracticeDeck(sampleGraph, sampleItems, {
        scope: 'guide',
        anchor_guide_id: 'Desc',
        tour_name: '',
        filter_scopes: []
      }).map((i) => i.id)
    ).toEqual(['q2']);

    expect(
      buildPracticeDeck(sampleGraph, sampleItems, {
        scope: 'subtree',
        anchor_guide_id: 'LessonA',
        tour_name: '',
        filter_scopes: []
      }).map((i) => i.id)
    ).toEqual(['q1', 'q2', 'q3']);

    expect(
      buildPracticeDeck(sampleGraph, sampleItems, {
        scope: 'learning_path',
        anchor_guide_id: 'LessonB',
        tour_name: '',
        filter_scopes: []
      }).map((i) => i.id)
    ).toEqual(['q3', 'q4']);

    expect(
      buildPracticeDeck(sampleGraph, sampleItems, {
        scope: 'tour',
        anchor_guide_id: '',
        tour_name: 'Core',
        filter_scopes: []
      }).map((i) => i.id)
    ).toEqual(['q3', 'q4']);

    expect(
      buildPracticeDeck(sampleGraph, sampleItems, {
        scope: 'graph',
        anchor_guide_id: '',
        tour_name: '',
        filter_scopes: ['lesson']
      }).map((i) => i.id)
    ).toEqual(['q3', 'q4']);
  });
});

describe('storage progress backup', () => {
  it('serializes and parses practice + quiz history cleanly', () => {
    const practiceHistory: Record<string, practice.PracticeRecordDTO> = {
      q1: {
        item_id: 'q1',
        guide_id: 'Defs',
        attempts: 3,
        correct_count: 2,
        last_correct: true,
        last_attempted_at: '2026-01-01T00:00:00.000Z'
      }
    };
    const quizHistory: Record<string, practice.QuizPracticeRecordDTO> = {
      'midterm::i1': {
        key: 'midterm::i1',
        quiz_id: 'midterm',
        item_id: 'i1',
        attempts: 1,
        correct_count: 0,
        last_correct: false,
        last_attempted_at: '2026-01-01T00:00:00.000Z'
      }
    };

    const json = serializeProgressBackup('Algorithms', practiceHistory, quizHistory);
    const restored = parseProgressBackup(json);
    expect(restored.practiceCount).toBe(1);
    expect(restored.quizCount).toBe(1);
    expect(restored.practiceHistory.q1.correct_count).toBe(2);
    expect(restored.quizHistory['midterm::i1'].last_correct).toBe(false);
  });

  it('round-trips notes, leaves out damaged ones, and accepts backups without any', () => {
    const time = '2026-01-01T00:00:00.000Z';
    const note = { id: 'n', guide_id: 'Loops', text: 'x', created_at: time, updated_at: time };
    const backup = parseProgressBackup(serializeProgressBackup('Algorithms', {}, {}, {}, { n: note }));
    expect(backup.notes).toEqual([note]);

    const damaged = { a: note, b: { ...note, text: 5 }, c: { ...note, updated_at: 'soon' }, d: null };
    const partly = parseProgressBackup(JSON.stringify({ notes: damaged }));
    expect(partly.notes).toEqual([note]);
    expect(partly.damagedNoteCount).toBe(3);

    const old = parseProgressBackup(serializeProgressBackup('Algorithms', {}, {}));
    expect([old.notes, old.damagedNoteCount]).toEqual([[], 0]);
  });

  it('rejects malformed backup payloads', () => {
    expect(() => parseProgressBackup('not-json')).toThrow('Invalid JSON file');
    expect(() => parseProgressBackup('[]')).toThrow('Backup file must be a JSON object');
  });
});
