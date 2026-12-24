import { describe, it, expect } from 'vitest';
import {
  buildBlueprintLayout,
  collectAncestorIds,
  findNextBlueprintGuide,
  wrapBlueprintLabel,
  type BlueprintGuideInput
} from './blueprintLayout';

const SAMPLE_SCOPES = ['definition', 'description', 'explanation', 'lesson'];

const SAMPLE_GUIDES: BlueprintGuideInput[] = [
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
  }
];

describe('blueprintLayout', () => {
  it('encloses expanded children strictly inside parent frame bounds with prerequisite edges', () => {
    const layout = buildBlueprintLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedIds: new Set(),
      expandAll: true,
      selectedGuideId: null
    });

    const lesson = layout.nodes.find((n) => n.guideId === 'memory-systems')!;
    const ptr = layout.nodes.find((n) => n.guideId === 'pointer-model')!;
    const heap = layout.nodes.find((n) => n.guideId === 'heap-lifecycle')!;

    expect(lesson.depth).toBe(0);
    expect(ptr.depth).toBe(1);
    expect(heap.depth).toBe(1);
    expect(lesson.isExpanded).toBe(true);

    // Children lie strictly inside parent bounds
    expect(ptr.x).toBeGreaterThan(lesson.x);
    expect(ptr.y).toBeGreaterThan(lesson.y);
    expect(heap.x + heap.width).toBeLessThan(lesson.x + lesson.width);
    expect(heap.y + heap.height).toBeLessThan(lesson.y + lesson.height);

    // Prerequisite flows left-to-right: pointer-model -> heap-lifecycle
    expect(heap.x).toBeGreaterThan(ptr.x + ptr.width);
    const edge = layout.edges.find(
      (e) => e.sourceGuideId === 'pointer-model' && e.targetGuideId === 'heap-lifecycle'
    );
    expect(edge).toBeDefined();
  });

  it('keeps collapsed frames compact and hides unexpanded descendants', () => {
    const layout = buildBlueprintLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedIds: new Set(),
      expandAll: false,
      selectedGuideId: null
    });

    expect(layout.nodes).toHaveLength(1);
    expect(layout.nodes[0].guideId).toBe('memory-systems');
    expect(layout.nodes[0].isExpanded).toBe(false);
    expect(layout.nodes[0].childCount).toBe(2);
    expect(layout.visibleGuideCount).toBe(1);
  });

  it('renders shared sub-guides inside each parent with distinct instanceKeys and parentCount > 1', () => {
    const sharedGuides: BlueprintGuideInput[] = [
      {
        id: 'lesson-a',
        scope: 'lesson',
        line_count: 30,
        prerequisites: [],
        sub_guides: [{ guide: 'shared-def' }]
      },
      {
        id: 'lesson-b',
        scope: 'lesson',
        line_count: 30,
        prerequisites: ['lesson-a'],
        sub_guides: [{ guide: 'shared-def' }]
      },
      {
        id: 'shared-def',
        scope: 'definition',
        line_count: 10,
        prerequisites: [],
        sub_guides: []
      }
    ];

    const layout = buildBlueprintLayout({
      guides: sharedGuides,
      scopes: ['definition', 'lesson'],
      expandedIds: new Set(),
      expandAll: true,
      selectedGuideId: null
    });

    const copies = layout.nodes.filter((n) => n.guideId === 'shared-def');
    expect(copies).toHaveLength(2);
    expect(copies[0].instanceKey).not.toBe(copies[1].instanceKey);
    expect(copies[0].parentCount).toBe(2);
    expect(copies[1].parentCount).toBe(2);
    expect(copies[0].x).not.toBe(copies[1].x);
    expect(layout.visibleGuideCount).toBe(3);
  });

  it('packs >4 independent siblings into wrapped horizontal shelves with no overlaps', () => {
    const fanOutGuides: BlueprintGuideInput[] = [
      {
        id: 'root',
        scope: 'lesson',
        line_count: 50,
        prerequisites: [],
        sub_guides: [
          { guide: 's1' },
          { guide: 's2' },
          { guide: 's3' },
          { guide: 's4' },
          { guide: 's5' },
          { guide: 's6' }
        ]
      },
      ...['s1', 's2', 's3', 's4', 's5', 's6'].map((id) => ({
        id,
        scope: 'definition',
        line_count: 12,
        prerequisites: [],
        sub_guides: []
      }))
    ];

    const layout = buildBlueprintLayout({
      guides: fanOutGuides,
      scopes: ['definition', 'lesson'],
      expandedIds: new Set(['root']),
      expandAll: false,
      selectedGuideId: null
    });

    const kids = layout.nodes.filter((n) => n.depth === 1);
    expect(kids).toHaveLength(6);

    // 6 siblings wrap into 2 shelf rows (4 + 2)
    const uniqueYs = new Set(kids.map((k) => k.y));
    expect(uniqueYs.size).toBe(2);

    // No two sibling boxes overlap
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i];
        const b = kids[j];
        const overlaps =
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('handles cyclic sub_guides safely without infinite recursion', () => {
    const cyclicGuides: BlueprintGuideInput[] = [
      { id: 'a', scope: 'lesson', line_count: 10, prerequisites: [], sub_guides: [{ guide: 'b' }] },
      { id: 'b', scope: 'lesson', line_count: 10, prerequisites: [], sub_guides: [{ guide: 'a' }] }
    ];

    const layout = buildBlueprintLayout({
      guides: cyclicGuides,
      scopes: ['lesson'],
      expandedIds: new Set(),
      expandAll: true,
      selectedGuideId: null
    });

    expect(layout.nodes.length).toBeGreaterThanOrEqual(2);
    expect(layout.visibleGuideCount).toBe(2);
  });

  it('collects ancestor IDs for auto-expanding the selected guide path', () => {
    const ancestors = collectAncestorIds(SAMPLE_GUIDES, 'deref-op');
    expect(Array.from(ancestors).sort()).toEqual([
      'address-and-deref',
      'memory-systems',
      'pointer-model'
    ]);
  });

  it('navigates prerequisites left/right and nesting hierarchy up/down via keyboard', () => {
    const layout = buildBlueprintLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedIds: new Set(),
      expandAll: true,
      selectedGuideId: 'pointer-model'
    });

    expect(findNextBlueprintGuide(layout, 'pointer-model', 'right')).toBe('heap-lifecycle');
    expect(findNextBlueprintGuide(layout, 'heap-lifecycle', 'left')).toBe('pointer-model');
    expect(findNextBlueprintGuide(layout, 'pointer-model', 'up')).toBe('memory-systems');
    expect(findNextBlueprintGuide(layout, 'memory-systems', 'down')).toBe('pointer-model');
  });

  it('wraps long guide IDs cleanly on separator boundaries', () => {
    expect(wrapBlueprintLabel('variables')).toEqual(['variables']);
    expect(wrapBlueprintLabel('address-and-dereference', 18)).toEqual([
      'address-and-',
      'dereference'
    ]);
  });

  it('routes all edges strictly through gutters without passing through any sibling frame', () => {
    const complexGuides: BlueprintGuideInput[] = [
      // Wide expanded frame in col 0 row 0
      {
        id: 'wide-parent',
        scope: 'lesson',
        line_count: 60,
        prerequisites: [],
        sub_guides: [{ guide: 'child-1' }, { guide: 'child-2' }, { guide: 'child-3' }]
      },
      { id: 'child-1', scope: 'definition', line_count: 10, prerequisites: [], sub_guides: [] },
      {
        id: 'child-2',
        scope: 'definition',
        line_count: 10,
        prerequisites: ['child-1'],
        sub_guides: []
      },
      {
        id: 'child-3',
        scope: 'definition',
        line_count: 10,
        prerequisites: ['child-1', 'child-2'],
        sub_guides: []
      },
      // Narrow leaf in col 0 row 1 (must not route vertically through wide-parent!)
      { id: 'narrow-leaf', scope: 'lesson', line_count: 20, prerequisites: [], sub_guides: [] },
      // Middle column nodes
      {
        id: 'mid-top',
        scope: 'lesson',
        line_count: 25,
        prerequisites: ['wide-parent', 'narrow-leaf'],
        sub_guides: []
      },
      {
        id: 'mid-bot',
        scope: 'lesson',
        line_count: 25,
        prerequisites: ['narrow-leaf'],
        sub_guides: []
      },
      // Final column with same-row skip + cross-row multi-column edges
      {
        id: 'end-top',
        scope: 'lesson',
        line_count: 30,
        prerequisites: ['wide-parent', 'mid-top', 'mid-bot'],
        sub_guides: []
      },
      {
        id: 'end-bot',
        scope: 'lesson',
        line_count: 30,
        prerequisites: ['wide-parent', 'narrow-leaf', 'mid-bot'],
        sub_guides: []
      }
    ];

    const layout = buildBlueprintLayout({
      guides: complexGuides,
      scopes: ['definition', 'lesson'],
      expandedIds: new Set(),
      expandAll: true,
      selectedGuideId: null
    });

    const EPS = 0.5;
    const segmentIntersectsBox = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      box: { x: number; y: number; width: number; height: number }
    ): boolean => {
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);
      // Orthogonal segment strictly intersects interior of box
      if (Math.abs(a.y - b.y) < EPS) {
        // Horizontal segment
        return (
          a.y > box.y + EPS &&
          a.y < box.y + box.height - EPS &&
          maxX > box.x + EPS &&
          minX < box.x + box.width - EPS
        );
      }
      if (Math.abs(a.x - b.x) < EPS) {
        // Vertical segment
        return (
          a.x > box.x + EPS &&
          a.x < box.x + box.width - EPS &&
          maxY > box.y + EPS &&
          minY < box.y + box.height - EPS
        );
      }
      return false;
    };

    expect(layout.edges.length).toBeGreaterThan(0);

    for (const edge of layout.edges) {
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
      expect(edge.path.startsWith('M ')).toBe(true);

      const siblings = layout.nodes.filter(
        (n) => (n.parentInstanceKey ?? 'root') === edge.containerKey
      );
      for (let i = 0; i < edge.points.length - 1; i++) {
        const p1 = edge.points[i];
        const p2 = edge.points[i + 1];
        for (const node of siblings) {
          expect(segmentIntersectsBox(p1, p2, node)).toBe(false);
        }
      }
    }

    // Multiple incoming edges on end-top should have distinct spread port Y coordinates
    const endTopIncoming = layout.edges.filter((e) => e.targetGuideId === 'end-top');
    expect(endTopIncoming).toHaveLength(3);
    const uniqueTargetYs = new Set(
      endTopIncoming.map((e) => Math.round(e.points[e.points.length - 1].y * 10) / 10)
    );
    expect(uniqueTargetYs.size).toBe(3);

    // Nested edges inside wide-parent must remain strictly inside wide-parent's bounds
    const wideParent = layout.nodes.find((n) => n.guideId === 'wide-parent')!;
    const nestedEdges = layout.edges.filter((e) => e.containerKey === wideParent.instanceKey);
    expect(nestedEdges.length).toBe(3);
    for (const edge of nestedEdges) {
      for (const p of edge.points) {
        expect(p.x).toBeGreaterThan(wideParent.x);
        expect(p.x).toBeLessThan(wideParent.x + wideParent.width);
        expect(p.y).toBeGreaterThan(wideParent.y + 38);
        expect(p.y).toBeLessThan(wideParent.y + wideParent.height);
      }
    }
  });
});
