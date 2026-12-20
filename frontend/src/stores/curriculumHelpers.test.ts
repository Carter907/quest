import { describe, expect, it } from 'vitest';
import type { curriculum } from '../../wailsjs/go/models';
import { getUnitStages, partitionByPlanned } from './curriculumHelpers';

function makeUnit(overrides: Partial<curriculum.CurriculumUnitDTO> = {}): curriculum.CurriculumUnitDTO {
  return {
    id: 'u1',
    title: 'Unit 1',
    goal: '',
    time_budget: '',
    topics: [],
    guides: [],
    quizzes: [],
    readings: [],
    projects: [],
    materials: [],
    done_criteria: [],
    progress: {
      completed: 0,
      total: 0,
      percent: 0,
      readings_completed: 0,
      readings_total: 0,
      projects_completed: 0,
      projects_total: 0,
      criteria_completed: 0,
      criteria_total: 0,
      quizzes_completed: 0,
      quizzes_total: 0,
      guides_available: 0,
      guides_planned: 0,
      quizzes_available: 0,
      quizzes_planned: 0
    },
    ...overrides
  } as curriculum.CurriculumUnitDTO;
}

describe('partitionByPlanned', () => {
  it('separates active and planned items while preserving order', () => {
    const items = [
      { id: 'a', status: 'available' },
      { id: 'b', status: 'planned' },
      { id: 'c', status: 'available' },
      { id: 'd', status: 'planned' }
    ];
    const result = partitionByPlanned(items);
    expect(result.active.map((x) => x.id)).toEqual(['a', 'c']);
    expect(result.planned.map((x) => x.id)).toEqual(['b', 'd']);
  });
});

describe('getUnitStages', () => {
  it('omits empty stages', () => {
    const unit = makeUnit({ goal: 'Only a goal' });
    expect(getUnitStages(unit)).toEqual([]);
  });

  it('computes stage tabs and completion fractions across Learn, Practice, and Verify', () => {
    const unit = makeUnit({
      topics: ['Topic A'],
      guides: [
        { id: 'g1', status: 'available', completed: true },
        { id: 'g2', status: 'available', completed: false },
        { id: 'g3', status: 'planned', completed: false }
      ] as curriculum.CurriculumGuideRefDTO[],
      readings: [{ id: 'r1', completed: true }] as curriculum.CurriculumReadingDTO[],
      quizzes: [{ id: 'q1', status: 'available', completed: true }] as curriculum.CurriculumQuizRefDTO[],
      projects: [{ id: 'p1', completed: true }] as curriculum.CurriculumProjectDTO[],
      done_criteria: [{ id: 'c1', completed: false }] as curriculum.CurriculumCriterionDTO[],
      progress: {
        completed: 4,
        total: 5,
        percent: 80,
        readings_completed: 1,
        readings_total: 1,
        projects_completed: 1,
        projects_total: 1,
        criteria_completed: 0,
        criteria_total: 1,
        quizzes_completed: 1,
        quizzes_total: 1,
        guides_available: 2,
        guides_planned: 1,
        quizzes_available: 1,
        quizzes_planned: 0
      }
    });

    const stages = getUnitStages(unit);
    expect(stages).toEqual([
      { id: 'learn', label: 'Learn', completed: 2, total: 3, isComplete: false },
      { id: 'practice', label: 'Practice', completed: 2, total: 2, isComplete: true },
      { id: 'verify', label: 'Verify', completed: 0, total: 1, isComplete: false }
    ]);
  });

  it('includes Learn stage with 0/0 when only topics or materials exist', () => {
    const unit = makeUnit({
      topics: ['Intro']
    });
    const stages = getUnitStages(unit);
    expect(stages).toEqual([
      { id: 'learn', label: 'Learn', completed: 0, total: 0, isComplete: false }
    ]);
  });
});
