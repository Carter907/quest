import { describe, expect, it } from 'vitest';
import type { graph } from '@qst/ui/models';
import { describeGuides, findStartGuideId } from './graphSummary';

function makeGraph(
  guides: [id: string, scope: string][],
  tours: graph.TourDTO[] = []
): graph.GraphDTO {
  return {
    title: 'Test',
    description: '',
    scopes: ['concept', 'topic', 'unit'],
    adherences: [],
    guides: guides.map(([id, scope]) => ({
      id,
      scope,
      line_count: 1,
      prerequisites: [],
      sub_guides: []
    })),
    tours
  };
}

describe('findStartGuideId', () => {
  const guides: [string, string][] = [
    ['Arrays', 'topic'],
    ['Variables', 'concept']
  ];

  it('prefers the first tour over the order of the guides', () => {
    const tours = [{ name: 'Basics', guides: ['Variables', 'Arrays'] }];
    expect(findStartGuideId(makeGraph(guides, tours))).toBe('Variables');
  });

  it('skips empty tours and guides that do not exist', () => {
    const tours = [
      { name: 'Empty', guides: [] },
      { name: 'Basics', guides: ['Deleted', 'Variables'] }
    ];
    expect(findStartGuideId(makeGraph(guides, tours))).toBe('Variables');
  });

  it('falls back to the first guide, or to nothing in an empty graph', () => {
    expect(findStartGuideId(makeGraph(guides))).toBe('Arrays');
    expect(findStartGuideId(makeGraph([]))).toBe('');
  });
});

describe('describeGuides', () => {
  it('splits the count by scope in manifest order', () => {
    expect(
      describeGuides(makeGraph([['A', 'topic'], ['B', 'concept'], ['C', 'concept']]))
    ).toBe('3 guides (2 concept, 1 topic)');
  });

  it('leaves out the split when every guide has the same scope', () => {
    expect(describeGuides(makeGraph([['A', 'concept']]))).toBe('1 guide');
    expect(describeGuides(makeGraph([]))).toBe('0 guides');
  });
});
