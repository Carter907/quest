import { describe, it, expect } from 'vitest';
import {
  buildMetroMapLayout,
  buildMetroRailPath,
  findNextMetroStation,
  wrapStationLabel,
  LARGE_GRAPH_THRESHOLD,
  type MetroGuideInput
} from './metroMapLayout';

const SAMPLE_SCOPES = ['definition', 'description', 'explanation', 'lesson'];

const SAMPLE_GUIDES: MetroGuideInput[] = [
  {
    id: 'memory-systems',
    scope: 'lesson',
    line_count: 50,
    prerequisites: [],
    sub_guides: [{ guide: 'pointer-model' }, { guide: 'heap-lifecycle' }]
  },
  {
    id: 'pointer-model',
    scope: 'explanation',
    line_count: 42,
    prerequisites: [],
    sub_guides: [{ guide: 'address-and-deref' }, { guide: 'pointer-math' }]
  },
  {
    id: 'heap-lifecycle',
    scope: 'explanation',
    line_count: 38,
    prerequisites: ['pointer-model'],
    sub_guides: []
  },
  {
    id: 'address-and-deref',
    scope: 'description',
    line_count: 30,
    prerequisites: [],
    sub_guides: [{ guide: 'address-op' }, { guide: 'deref-op' }]
  },
  {
    id: 'pointer-math',
    scope: 'description',
    line_count: 28,
    prerequisites: ['address-and-deref'],
    sub_guides: []
  },
  {
    id: 'address-op',
    scope: 'definition',
    line_count: 15,
    prerequisites: [],
    sub_guides: []
  },
  {
    id: 'deref-op',
    scope: 'definition',
    line_count: 18,
    prerequisites: ['address-op'],
    sub_guides: []
  },
  {
    id: 'null-ptr',
    scope: 'definition',
    line_count: 14,
    prerequisites: ['address-op'],
    sub_guides: []
  }
];

describe('metroMapLayout', () => {
  it('orders scope bands top-to-bottom from highest abstraction to leaf', () => {
    const layout = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    expect(layout.bands.map((b) => b.scope)).toEqual([
      'lesson',
      'explanation',
      'description',
      'definition'
    ]);
    expect(layout.bands[0].yTop).toBeLessThan(layout.bands[1].yTop);
    expect(layout.bands[1].yTop).toBeLessThan(layout.bands[2].yTop);
    expect(layout.bands[2].yTop).toBeLessThan(layout.bands[3].yTop);
  });

  it('splits branching same-scope prerequisites onto parallel sub-tracks with 45° forks', () => {
    const layout = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    const deref = layout.stations.find((s) => s.id === 'deref-op')!;
    const nullPtr = layout.stations.find((s) => s.id === 'null-ptr')!;
    expect(deref.col).toBe(nullPtr.col);
    expect(deref.subTrack).not.toBe(nullPtr.subTrack);
    expect(deref.y).not.toBe(nullPtr.y);

    const forkedRail = layout.rails.find(
      (r) => r.source === 'address-op' && r.target === 'null-ptr'
    );
    expect(forkedRail).toBeDefined();
    // Forked path has 3 line segments (M -> L -> L -> L)
    expect(forkedRail!.path.match(/ L /g)?.length).toBe(3);
  });

  it('connects sub_guides via vertical transfer corridors across N -> N-1 bands', () => {
    const layout = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    const transfer = layout.transfers.find(
      (t) => t.source === 'pointer-model' && t.target === 'address-and-deref'
    );
    expect(transfer).toBeDefined();
    expect(transfer!.sourceLevel).toBe(2);
    expect(transfer!.targetLevel).toBe(1);
  });

  it('applies progressive drill-down on large graphs and reveals expanded/selected branches', () => {
    const largeGuides: MetroGuideInput[] = [
      {
        id: 'top-lesson',
        scope: 'lesson',
        line_count: 50,
        prerequisites: [],
        sub_guides: [{ guide: 'mid-exp' }]
      },
      {
        id: 'mid-exp',
        scope: 'explanation',
        line_count: 40,
        prerequisites: [],
        sub_guides: [{ guide: 'low-desc-0' }]
      }
    ];

    for (let i = 0; i < LARGE_GRAPH_THRESHOLD + 4; i++) {
      largeGuides.push({
        id: `low-desc-${i}`,
        scope: 'description',
        line_count: 20,
        prerequisites: [],
        sub_guides: []
      });
    }

    // Default collapsed view on large graph shows only top 2 tiers (lesson + explanation)
    const collapsed = buildMetroMapLayout({
      guides: largeGuides,
      scopes: ['description', 'explanation', 'lesson'],
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    expect(collapsed.isLargeGraph).toBe(true);
    expect(collapsed.visibleGuideCount).toBe(2);
    const midStation = collapsed.stations.find((s) => s.id === 'mid-exp')!;
    expect(midStation.hiddenChildCount).toBe(1);

    // Selecting mid-exp reveals its direct sub-guide low-desc-0
    const revealed = buildMetroMapLayout({
      guides: largeGuides,
      scopes: ['description', 'explanation', 'lesson'],
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: 'mid-exp'
    });

    expect(revealed.stations.some((s) => s.id === 'low-desc-0')).toBe(true);
  });

  it('builds straight path when y1 === y2 and chamfered path when y1 !== y2', () => {
    const straight = buildMetroRailPath(0, 100, 200, 100);
    expect(straight.path).toBe('M 0 100 L 200 100');

    const forked = buildMetroRailPath(0, 100, 200, 158);
    expect(forked.path.startsWith('M 0 100 L ')).toBe(true);
    expect(forked.path.endsWith(' L 200 158')).toBe(true);
  });

  it('wraps long guide IDs cleanly on separator boundaries into at most 2 lines', () => {
    expect(wrapStationLabel('variables')).toEqual(['variables']);
    expect(wrapStationLabel('address-and-dereference', 18)).toEqual([
      'address-and-',
      'dereference'
    ]);
  });

  it('steps down rail thickness from top scope to leaf scope', () => {
    const layout = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    expect(layout.bands[0].railWidth).toBeGreaterThan(layout.bands[1].railWidth);
    expect(layout.bands[1].railWidth).toBeGreaterThan(layout.bands[2].railWidth);
    expect(layout.bands[2].railWidth).toBeGreaterThan(layout.bands[3].railWidth);
  });

  it('ignores empty top scopes in manifest when choosing default visible tiers on large graphs', () => {
    const threeTierLarge: MetroGuideInput[] = [
      { id: 'exp-1', scope: 'explanation', line_count: 30, prerequisites: [], sub_guides: [{ guide: 'desc-1' }] },
      { id: 'desc-1', scope: 'description', line_count: 25, prerequisites: [], sub_guides: [{ guide: 'def-0' }] }
    ];
    for (let i = 0; i < LARGE_GRAPH_THRESHOLD + 4; i++) {
      threeTierLarge.push({
        id: `def-${i}`,
        scope: 'definition',
        line_count: 15,
        prerequisites: [],
        sub_guides: []
      });
    }

    // 'lesson' is declared in manifest scopes, but has 0 guides
    const layout = buildMetroMapLayout({
      guides: threeTierLarge,
      scopes: ['definition', 'description', 'explanation', 'lesson'],
      expandedStationIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    // Top 2 POPULATED scopes (explanation + description) should be enabled by default
    expect(layout.scopeSummaries.map((s) => s.scope)).toEqual([
      'explanation',
      'description',
      'definition'
    ]);
    expect(layout.scopeSummaries.filter((s) => s.isEnabled).map((s) => s.scope)).toEqual([
      'explanation',
      'description'
    ]);
    expect(layout.visibleGuideCount).toBe(2);
  });

  it('isolates the selected guide neighborhood in localMode across horizontal prereqs and vertical sub_guides', () => {
    const layout = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: false,
      localMode: true,
      selectedGuideId: 'pointer-model'
    });

    const visibleIds = layout.stations.map((s) => s.id).sort();
    // Should include: pointer-model (anchor), heap-lifecycle (direct downstream same-scope),
    // memory-systems (parent above), address-and-deref & pointer-math (direct sub-guides below).
    // Should NOT include leaf definitions (address-op, deref-op, null-ptr).
    expect(visibleIds).toEqual([
      'address-and-deref',
      'heap-lifecycle',
      'memory-systems',
      'pointer-math',
      'pointer-model'
    ]);
  });

  it('walks stations graph-first along prereqs/transfers and falls back spatially', () => {
    const layout = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: true,
      selectedGuideId: 'pointer-model'
    });

    // Horizontal prerequisite rail: pointer-model -> heap-lifecycle
    expect(findNextMetroStation(layout, 'pointer-model', 'right')).toBe('heap-lifecycle');
    expect(findNextMetroStation(layout, 'heap-lifecycle', 'left')).toBe('pointer-model');

    // Vertical sub-guide transfers: pointer-model <-> memory-systems / address-and-deref
    expect(findNextMetroStation(layout, 'pointer-model', 'up')).toBe('memory-systems');
    expect(findNextMetroStation(layout, 'pointer-model', 'down')).toBe('address-and-deref');

    // Spatial fallback: heap-lifecycle has no sub-guides, pressing down steps to nearest station below
    expect(findNextMetroStation(layout, 'heap-lifecycle', 'down')).toBe('pointer-math');
  });

  it('maps scope bands to semantic metro tier CSS tokens while preserving rail width hierarchy', () => {
    const light = buildMetroMapLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedStationIds: new Set(),
      expandAll: true,
      selectedGuideId: null,
      theme: 'light'
    });

    const lessonBand = light.bands.find((b) => b.scope === 'lesson')!;
    const defBand = light.bands.find((b) => b.scope === 'definition')!;
    expect(lessonBand.color).toBe('var(--metro-tier-0)');
    expect(defBand.color).toBe('var(--metro-tier-3)');
    expect(lessonBand.railWidth).toBeGreaterThan(defBand.railWidth);
  });
});
