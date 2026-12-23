import { describe, expect, it } from 'vitest';
import type { curriculum } from '../models';
import { buildCurriculumTree, filterCurriculums } from './curriculumTree';

function makeTrack(
  overrides: Partial<curriculum.CurriculumSummaryDTO>
): curriculum.CurriculumSummaryDTO {
  return {
    id: 'track-1',
    title: 'Track 1',
    subtitle: '',
    description: '',
    profile: '',
    target_outcome: '',
    timeline: '',
    file_path: 'curriculums/track-1.yaml',
    folder_path: '',
    tags: [],
    unit_count: 2,
    progress: {
      completed: 0,
      total: 10,
      percent: 0,
      signoff_completed: 0,
      signoff_total: 0,
      planned_guides: 0,
      planned_quizzes: 0
    },
    ...overrides
  };
}

describe('curriculumTree', () => {
  it('organizes nested curriculum folders with natural numeric sorting and rolled-up counts', () => {
    const tracks = [
      makeTrack({
        id: 't10',
        title: 'Sprint 10',
        folder_path: 'web/phase-10',
        progress: {
          completed: 3,
          total: 5,
          percent: 60,
          signoff_completed: 0,
          signoff_total: 0,
          planned_guides: 0,
          planned_quizzes: 0
        }
      }),
      makeTrack({
        id: 't2',
        title: 'Sprint 2',
        folder_path: 'web/phase-2',
        progress: {
          completed: 2,
          total: 5,
          percent: 40,
          signoff_completed: 0,
          signoff_total: 0,
          planned_guides: 0,
          planned_quizzes: 0
        }
      }),
      makeTrack({
        id: 'root',
        title: 'Core Track',
        folder_path: ''
      })
    ];

    const tree = buildCurriculumTree(tracks);
    expect(tree.curriculums.map((c) => c.id)).toEqual(['root']);
    expect(tree.folders).toHaveLength(1);
    expect(tree.folders[0].name).toBe('web');
    expect(tree.folders[0].trackCount).toBe(2);
    expect(tree.folders[0].completedItems).toBe(5);
    expect(tree.folders[0].totalItems).toBe(10);
    expect(tree.folders[0].folders.map((f) => f.name)).toEqual(['phase-2', 'phase-10']);
  });

  it('filters curriculums by title, subtitle, folder path, and tags', () => {
    const tracks = [
      makeTrack({ id: 'js', title: 'JavaScript Sprint', subtitle: 'Full-Stack', tags: ['node'] }),
      makeTrack({ id: 'algo', title: 'Algorithms', folder_path: 'interview', tags: ['dsa'] })
    ];

    expect(filterCurriculums(tracks, 'full-stack').map((c) => c.id)).toEqual(['js']);
    expect(filterCurriculums(tracks, 'interview').map((c) => c.id)).toEqual(['algo']);
    expect(filterCurriculums(tracks, 'node').map((c) => c.id)).toEqual(['js']);
    expect(filterCurriculums(tracks, '').length).toBe(2);
  });
});
