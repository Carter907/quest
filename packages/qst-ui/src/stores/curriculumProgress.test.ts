import { describe, expect, it } from 'vitest';
import type { curriculum } from '../models';
import { hydrateCurriculumDetail } from './curriculumProgress';

function makeSampleDetail(): curriculum.CurriculumDetailDTO {
  return {
    id: 'systems/intro',
    title: 'Systems Intro',
    subtitle: '',
    description: '',
    profile: '',
    target_outcome: '',
    timeline: '',
    folder_path: 'systems',
    tags: ['systems'],
    resources: { primary_spine: [], triage: [] },
    units: [
      {
        id: 'u1',
        title: 'Unit 1',
        goal: '',
        time_budget: '',
        topics: [],
        guides: [
          {
            id: 'variables',
            title: 'Variables',
            suggested_path: '',
            optional: false,
            status: 'available',
            scope: 'definition',
            line_count: 20,
            item_count: 2,
            mastered_count: 0,
            attempted_count: 0,
            check_key: 'curriculum:systems/intro:unit:u1:guide:variables',
            completed: false
          },
          {
            id: 'pointers',
            title: 'Pointers',
            suggested_path: '',
            optional: false,
            status: 'planned',
            scope: '',
            line_count: 0,
            item_count: 0,
            mastered_count: 0,
            attempted_count: 0,
            check_key: 'curriculum:systems/intro:unit:u1:guide:pointers',
            completed: false
          }
        ],
        quizzes: [
          {
            id: 'drill-1',
            title: 'Drill 1',
            suggested_path: '',
            mastery_threshold: 0.5,
            optional: false,
            status: 'available',
            item_count: 2,
            mastered_count: 0,
            attempted_count: 0,
            mastery_ratio: 0,
            auto_completed: false,
            manual_completed: false,
            completed: false,
            check_key: 'curriculum:systems/intro:unit:u1:quiz:drill-1'
          }
        ],
        readings: [
          {
            id: 'r1',
            title: 'Ch 1',
            url: 'https://example.com',
            source: '',
            optional: false,
            check_key: 'curriculum:systems/intro:unit:u1:reading:r1',
            completed: false
          },
          {
            id: 'r2',
            title: 'Optional Ch',
            url: 'https://example.com/opt',
            source: '',
            optional: true,
            check_key: 'curriculum:systems/intro:unit:u1:reading:r2',
            completed: false
          }
        ],
        projects: [],
        materials: [],
        done_criteria: [
          {
            id: 'c1',
            text: 'Understand memory',
            check_key: 'curriculum:systems/intro:unit:u1:criterion:c1',
            completed: false
          }
        ],
        progress: {
          completed: 0,
          total: 3,
          percent: 0,
          readings_completed: 0,
          readings_total: 1,
          projects_completed: 0,
          projects_total: 0,
          criteria_completed: 0,
          criteria_total: 1,
          quizzes_completed: 0,
          quizzes_total: 1,
          guides_available: 1,
          guides_planned: 1,
          quizzes_available: 1,
          quizzes_planned: 0
        }
      }
    ],
    signoff_checklist: [
      {
        id: 's1',
        text: 'Capstone passed',
        check_key: 'curriculum:systems/intro:signoff:s1',
        completed: false
      }
    ],
    progress: {
      completed: 0,
      total: 4,
      percent: 0,
      signoff_completed: 0,
      signoff_total: 1,
      planned_guides: 1,
      planned_quizzes: 0
    }
  };
}

describe('hydrateCurriculumDetail', () => {
  it('computes guide mastery, quiz auto-completion, manual checks, and track rollups', () => {
    const hydrated = hydrateCurriculumDetail(makeSampleDetail(), {
      allItems: [
        { id: 'Q1', guide_id: 'variables', segment: '1-5', scope: 'definition', type: 'mc', prompt: '' },
        { id: 'Q2', guide_id: 'variables', segment: '6-10', scope: 'definition', type: 'mc', prompt: '' }
      ],
      standaloneQuizzes: [],
      practiceHistory: {
        Q1: { item_id: 'Q1', guide_id: 'variables', attempts: 1, correct_count: 1, last_correct: true, last_attempted_at: '' },
        Q2: { item_id: 'Q2', guide_id: 'variables', attempts: 1, correct_count: 0, last_correct: false, last_attempted_at: '' }
      },
      quizHistory: {
        'drill-1::QZ1': { key: 'drill-1::QZ1', quiz_id: 'drill-1', item_id: 'QZ1', attempts: 1, correct_count: 1, last_correct: true, last_attempted_at: '' }
      },
      curriculumChecks: {
        'curriculum:systems/intro:unit:u1:reading:r1': true,
        'curriculum:systems/intro:unit:u1:reading:r2': true, // optional — should not inflate total
        'curriculum:systems/intro:signoff:s1': true
      }
    });

    const u = hydrated.units[0];
    expect(u.guides[0].attempted_count).toBe(2);
    expect(u.guides[0].mastered_count).toBe(1);

    // 1/2 = 0.5 >= threshold 0.5 => auto-completed
    expect(u.quizzes[0].mastery_ratio).toBe(0.5);
    expect(u.quizzes[0].auto_completed).toBe(true);
    expect(u.quizzes[0].completed).toBe(true);

    // Required in u1: quiz (done) + r1 (done) + c1 (not done) = 2/3
    expect(u.progress.completed).toBe(2);
    expect(u.progress.total).toBe(3);
    expect(u.progress.percent).toBe(67);

    // Track: u1 (2/3) + signoff (1/1) = 3/4 = 75%
    expect(hydrated.progress.completed).toBe(3);
    expect(hydrated.progress.total).toBe(4);
    expect(hydrated.progress.percent).toBe(75);
    expect(hydrated.progress.signoff_completed).toBe(1);
    expect(hydrated.progress.planned_guides).toBe(1);
  });

  it('completes a quiz only from answers to the questions it has now', () => {
    const record = (item: string) => ({
      key: `drill-1::${item}`,
      quiz_id: 'drill-1',
      item_id: item,
      attempts: 1,
      correct_count: 1,
      last_correct: true,
      last_attempted_at: ''
    });
    const summary = {
      id: 'drill-1',
      title: 'Drill 1',
      description: '',
      folder_path: '',
      tags: [],
      related_guides: [],
      item_count: 3,
      item_ids: ['new1', 'new2', 'kept']
    };
    const hydrate = (standaloneQuizzes: (typeof summary)[]) =>
      hydrateCurriculumDetail(makeSampleDetail(), {
        allItems: [],
        standaloneQuizzes,
        practiceHistory: {},
        quizHistory: Object.fromEntries(
          ['old1', 'old2', 'kept'].map((item) => [`drill-1::${item}`, record(item)])
        ),
        curriculumChecks: {}
      }).units[0].quizzes[0];

    expect(hydrate([summary])).toMatchObject({
      item_count: 3,
      attempted_count: 1,
      mastered_count: 1,
      auto_completed: false
    });
    // An older published graph doesn't list its questions, so the count stops at the quiz's length.
    expect(hydrate([])).toMatchObject({ item_count: 2, mastered_count: 2, mastery_ratio: 1 });
  });
});
