import { describe, expect, it } from 'vitest';
import type { graph } from '@qst/ui/models';
import { buildGuideLists } from './guideLists';

interface GuideSpec {
  folder?: string;
  after?: string[];
  parts?: string[];
}

function makeGraph(guides: Record<string, GuideSpec>, tours: graph.TourDTO[] = []): graph.GraphDTO {
  return {
    title: 'Test',
    description: '',
    scopes: ['concept'],
    adherences: [],
    guides: Object.entries(guides).map(([id, { folder = '', after = [], parts = [] }]) => ({
      id,
      scope: 'concept',
      folder_path: folder,
      line_count: 1,
      prerequisites: after,
      sub_guides: parts.map((guide) => ({ guide, adherence: 'strict', segment: '' }))
    })),
    tours
  };
}

/** Flattens a list to `['# Heading', 'Guide', ...]`. */
function outline(list: ReturnType<typeof buildGuideLists>[number]): string[] {
  return list.sections.flatMap((section) => [`# ${section.heading}`, ...section.guideIds]);
}

describe('buildGuideLists', () => {
  it('keeps the tour order and names sections after their topic guide or folder', () => {
    const lists = buildGuideLists(
      makeGraph(
        {
          Arrays: { folder: 'arrays' },
          Matrices: { folder: 'arrays' },
          'For Loops': { folder: 'units/c-loops' },
          'While Loops': { folder: 'units/c-loops' },
          'IO and Files': { folder: 'io', parts: ['Input'] },
          Input: { folder: 'io' }
        },
        [{ name: 'C', guides: ['Input', 'IO and Files', 'For Loops', 'While Loops', 'Arrays', 'Matrices'] }]
      )
    );
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ name: 'C', ordered: true, guideCount: 6 });
    expect(outline(lists[0])).toEqual([
      '# IO and Files',
      'Input',
      'IO and Files',
      '# C loops',
      'For Loops',
      'While Loops',
      '# Arrays',
      'Arrays',
      'Matrices'
    ]);
  });

  it('starts a new section when a tour returns to a folder', () => {
    const [list] = buildGuideLists(
      makeGraph(
        {
          A: { folder: 'one' },
          B: { folder: 'one' },
          C: { folder: 'two' },
          D: { folder: 'two' },
          E: { folder: 'one' },
          F: { folder: 'one' }
        },
        [{ name: 'Mixed', guides: ['A', 'B', 'C', 'D', 'E', 'F'] }]
      )
    );
    expect(outline(list)).toEqual(['# One', 'A', 'B', '# Two', 'C', 'D', '# One', 'E', 'F']);
  });

  it('drops the headings of a tour that hops between folders', () => {
    const [list] = buildGuideLists(
      makeGraph({ A: { folder: 'one' }, B: { folder: 'two' }, C: { folder: 'one' } }, [
        { name: 'Review', guides: ['A', 'B', 'C'] }
      ])
    );
    expect(outline(list)).toEqual(['# ', 'A', 'B', 'C']);
  });

  it('gives each tour a list, then one for the guides left over', () => {
    const lists = buildGuideLists(
      makeGraph({ A: {}, B: {}, C: {} }, [
        { name: 'First', guides: ['B', 'Deleted'] },
        { name: 'Empty', guides: ['Deleted'] },
        { name: 'Second', guides: ['A', 'B'] }
      ])
    );
    expect(lists.map((list) => [list.name, list.guideCount, list.ordered])).toEqual([
      ['First', 1, true],
      ['Second', 2, true],
      ['Other guides', 1, false]
    ]);
  });

  it('puts what a guide builds on first when there is no tour', () => {
    const lists = buildGuideLists(
      makeGraph({
        Advanced: { folder: 'later', after: ['Topic'] },
        Expert: { folder: 'later', after: ['Advanced'] },
        Basics: { folder: 'start' },
        Topic: { folder: 'start', parts: ['Basics'] }
      })
    );
    expect(lists).toHaveLength(1);
    expect(lists[0]).toMatchObject({ name: 'Guides', ordered: false });
    expect(outline(lists[0])).toEqual(['# Topic', 'Basics', 'Topic', '# Later', 'Advanced', 'Expert']);
  });

  it('survives guides that depend on each other', () => {
    const [list] = buildGuideLists(makeGraph({ A: { after: ['B'] }, B: { after: ['A'] } }));
    expect(outline(list)).toEqual(['# ', 'B', 'A']);
  });

  it('leaves a lone folder unnamed, and lists nothing for an empty graph', () => {
    const [list] = buildGuideLists(makeGraph({ A: { folder: 'guides' } }));
    expect(outline(list)).toEqual(['# ', 'A']);
    expect(buildGuideLists(makeGraph({}))).toEqual([]);
  });
});
