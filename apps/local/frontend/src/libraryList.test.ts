import { describe, expect, it } from 'vitest';
import type { GraphSummary } from './api';
import {
  describeDate,
  filterGraphs,
  graphDescription,
  graphLink,
  graphTitle,
  groupGraphs,
  recentGraphs
} from './libraryList';

function graph(name: string, title: string, more: Partial<GraphSummary> = {}): GraphSummary {
  return {
    name,
    folder: name.includes('/') ? name.split('/')[0] : '',
    title,
    description: '',
    subjects: [],
    guide_count: 1,
    question_count: 0,
    quiz_count: 0,
    curriculum_count: 0,
    last_used: '',
    problem: '',
    can_edit: true,
    ...more
  };
}

const names = (graphs: GraphSummary[]) => graphs.map(({ name }) => name);

describe('titles and descriptions', () => {
  it("uses the folder's name until the graph has a title", () => {
    const untitled = graph('Maps/QGIS', 'Your New Knowledge', {
      description: 'What can you say about this knowledge?'
    });
    expect([graphTitle(untitled), graphDescription(untitled)]).toEqual(['QGIS', '']);
    expect(graphTitle(graph('pytorch', ' '))).toBe('pytorch');
    // The server uses the whole name for a graph that it can't read.
    expect(graphTitle(graph('Maps/Broken', 'Maps/Broken'))).toBe('Broken');
  });

  it('keeps what the author wrote', () => {
    const mine = graph('git', 'Git & GitHub', { description: 'Everyday commands' });
    expect([graphTitle(mine), graphDescription(mine)]).toEqual(['Git & GitHub', 'Everyday commands']);
  });
});

describe('graphLink', () => {
  it('opens a graph with a broken study file only for editing', () => {
    expect(graphLink(graph('Maps/QGIS', 'QGIS'))).toBe('/graphs/Maps%2FQGIS');
    expect(graphLink(graph('a', 'A', { problem: 'items.yaml' }))).toBe('/studio/a');
    expect(graphLink(graph('a', 'A', { problem: 'manifest', can_edit: false }))).toBe('');
  });
});

describe('recentGraphs', () => {
  it('lists the five used last, without unused ones or those that do not open', () => {
    const used = [3, 1, 6, 2, 5, 4].map((day) =>
      graph(`day${day}`, `Day ${day}`, { last_used: `2026-01-0${day}T00:00:00Z` })
    );
    const all = [
      graph('unused', 'Unused'),
      graph('lost', 'Lost', { last_used: '2026-02-01T00:00:00Z', problem: 'x', can_edit: false }),
      ...used
    ];
    expect(names(recentGraphs(all))).toEqual(['day6', 'day5', 'day4', 'day3', 'day2']);
    expect(recentGraphs([graph('unused', 'Unused')])).toEqual([]);
  });
});

describe('groupGraphs', () => {
  it('puts graphs outside folders first, and sorts by the title shown', () => {
    const all = [
      graph('Web/css', 'CSS'),
      graph('z', 'algebra'),
      graph('Maps/QGIS', 'Your New Knowledge'),
      graph('Maps/PostGIS', 'PostGIS'),
      graph('b', 'Part 10'),
      graph('c', 'Part 2')
    ];
    expect(groupGraphs(all).map(({ folder, graphs }) => [folder, names(graphs)])).toEqual([
      ['', ['z', 'c', 'b']],
      ['Maps', ['Maps/PostGIS', 'Maps/QGIS']],
      ['Web', ['Web/css']]
    ]);
    expect(names(all)[0]).toBe('Web/css'); // the given list keeps its order
  });
});

describe('filterGraphs', () => {
  const all = [
    graph('data', 'Data-Intensive Applications', { description: 'For people who know SQL' }),
    graph('sql-basics', 'SQL Basics'),
    graph('COP_3514', 'Program Design'),
    graph('GIS Knowledge/PostGIS', 'PostGIS Fundamentals'),
    graph('pytorch', 'Your New Knowledge', { description: 'What can you say about this knowledge?' })
  ];

  it('puts matching names before matching descriptions', () => {
    expect(names(filterGraphs(all, ' sql '))).toEqual(['sql-basics', 'data']);
  });

  it('looks for every word, in the folder too', () => {
    expect(names(filterGraphs(all, 'knowledge POST'))).toEqual(['GIS Knowledge/PostGIS']);
    expect(names(filterGraphs(all, 'cop'))).toEqual(['COP_3514']);
    expect(filterGraphs(all, 'sql maps')).toEqual([]);
  });

  it('puts matching subjects between names and descriptions', () => {
    const maths = [
      graph('a', 'Algorithms', { description: 'Needs some mathematics' }),
      graph('c', 'Calculus', { subjects: ['Mathematics', 'Data and AI'] }),
      graph('d', 'Discrete Mathematics')
    ];
    expect(names(filterGraphs(maths, 'mathematics'))).toEqual(['d', 'c', 'a']);
    expect(names(filterGraphs(maths, 'calculus data'))).toEqual(['c']);
    expect(filterGraphs(maths, 'law')).toEqual([]);
  });

  it('ignores the starter text that the page hides', () => {
    expect(names(filterGraphs(all, 'new'))).toEqual([]);
    expect(names(filterGraphs(all, 'torch'))).toEqual(['pytorch']);
  });
});

describe('describeDate', () => {
  it('is as short as it can be', () => {
    const now = new Date(2026, 11, 29, 9);
    expect(describeDate(new Date(2026, 11, 29, 1).toISOString(), now)).toBe('Today');
    expect(describeDate(new Date(2026, 11, 21).toISOString(), now)).toBe('Dec 21');
    expect(describeDate(new Date(2025, 11, 29).toISOString(), now)).toBe('Dec 29, 2025');
  });
});
