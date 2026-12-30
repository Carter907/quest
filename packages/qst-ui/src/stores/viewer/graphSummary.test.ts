import { describe, expect, it } from 'vitest';
import type { graph } from '../../models';
import { describeGuides, describeSubjects, joinNames } from './graphSummary';

function makeGraph(guides: [id: string, scope: string][]): graph.GraphDTO {
  return {
    title: 'Test',
    description: '',
    scopes: ['concept', 'topic', 'unit'],
    guides: guides.map(([id, scope]) => ({
      id,
      scope,
      line_count: 1,
      prerequisites: [],
      sub_guides: []
    })),
    tours: []
  };
}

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

describe('joinNames', () => {
  it('lists names as prose', () => {
    expect(joinNames([])).toBe('');
    expect(joinNames(['Ada'])).toBe('Ada');
    expect(joinNames(['Ada', 'Ben'])).toBe('Ada and Ben');
    expect(joinNames(['Ada', 'Ben', 'Cy'])).toBe('Ada, Ben and Cy');
  });
});

describe('describeSubjects', () => {
  it('lists subjects in the manifest order', () => {
    expect(describeSubjects(['Mathematics'])).toBe('Subject: Mathematics');
    expect(describeSubjects(['Science', 'Data and AI', 'Law'])).toBe(
      'Subjects: Science, Data and AI, Law'
    );
  });
});
