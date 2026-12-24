export interface BlueprintSubGuide {
  guide: string;
  adherence?: string;
  segment?: string;
}

export interface BlueprintGuideInput {
  id: string;
  scope: string;
  line_count: number;
  prerequisites: string[];
  sub_guides: BlueprintSubGuide[];
}

export interface BlueprintNode {
  instanceKey: string;
  guideId: string;
  scope: string;
  scopeLabel: string;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  labelLines: string[];
  childCount: number;
  isExpanded: boolean;
  parentCount: number;
  parentInstanceKey: string | null;
  lineCount: number;
  prereqCount: number;
}

export interface BlueprintPoint {
  x: number;
  y: number;
}

export interface BlueprintEdge {
  id: string;
  containerKey: string;
  depth: number;
  sourceKey: string;
  targetKey: string;
  sourceGuideId: string;
  targetGuideId: string;
  points: BlueprintPoint[];
  path: string;
}

export interface BlueprintLayout {
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
  maxDepth: number;
  visibleGuideCount: number;
  totalGuideCount: number;
  expandableGuideCount: number;
  isLargeGraph: boolean;
  bounds: {
    width: number;
    height: number;
  };
}

export interface BlueprintLayoutOptions {
  guides: BlueprintGuideInput[];
  scopes: string[];
  expandedIds: Set<string>;
  expandAll: boolean;
  selectedGuideId: string | null;
}

export const LARGE_GRAPH_THRESHOLD = 24;

const LEAF_WIDTH = 180;
const LEAF_HEIGHT = 48;
const COLLAPSED_WIDTH = 208;
const COLLAPSED_HEIGHT = 56;
const FRAME_HEADER_HEIGHT = 38;
const FRAME_PAD_X = 22;
const FRAME_PAD_TOP = 18;
const FRAME_PAD_BOTTOM = 22;
const COL_GAP = 56;
const ROW_GAP = 28;
const LANE_SPACING = 8;
const GUTTER_MARGIN = 14;
const CORNER_RADIUS = 6;
const PORT_SPACING = 7;
const ARROW_INSET = 4;
const CANVAS_PAD = 48;
const MAX_SIBLING_COLS = 4;

/**
 * Wraps a guide ID cleanly onto up to 2 lines, preferring '-', '_', or space boundaries.
 */
export function wrapBlueprintLabel(id: string, maxCharsPerLine = 22): string[] {
  if (id.length <= maxCharsPerLine) return [id];

  let splitIdx = -1;
  for (
    let i = Math.min(id.length - 1, maxCharsPerLine - 1);
    i >= Math.floor(maxCharsPerLine * 0.4);
    i--
  ) {
    const ch = id[i];
    if (ch === '-' || ch === '_' || ch === ' ') {
      splitIdx = i + 1;
      break;
    }
  }

  let line1: string;
  let rest: string;
  if (splitIdx > 0 && splitIdx < id.length) {
    line1 = id.slice(0, splitIdx).trimEnd();
    rest = id.slice(splitIdx).trimStart();
  } else {
    line1 = id.slice(0, maxCharsPerLine);
    rest = id.slice(maxCharsPerLine);
  }

  const line2 =
    rest.length > maxCharsPerLine ? `${rest.slice(0, maxCharsPerLine - 1)}…` : rest;
  return [line1, line2];
}

/**
 * Collects all ancestor guide IDs of targetId via sub_guides parent links (cycle-safe).
 */
export function collectAncestorIds(
  guides: BlueprintGuideInput[],
  targetId: string | null
): Set<string> {
  const ancestors = new Set<string>();
  if (!targetId) return ancestors;

  const byId = new Set(guides.map((g) => g.id));
  if (!byId.has(targetId)) return ancestors;

  const parentsOf = new Map<string, string[]>();
  for (const g of guides) {
    for (const sg of g.sub_guides || []) {
      if (sg.guide !== g.id && byId.has(sg.guide)) {
        if (!parentsOf.has(sg.guide)) parentsOf.set(sg.guide, []);
        parentsOf.get(sg.guide)!.push(g.id);
      }
    }
  }

  const queue = [targetId];
  const seen = new Set<string>([targetId]);
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const pid of parentsOf.get(curr) || []) {
      if (!seen.has(pid)) {
        seen.add(pid);
        ancestors.add(pid);
        queue.push(pid);
      }
    }
  }

  return ancestors;
}

function roundCoord(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Simplifies an orthogonal polyline (removing duplicate and collinear interior points)
 * and serializes it to an SVG path with crisp rounded corners.
 */
export function buildRoundedOrthogonalPath(
  rawPoints: BlueprintPoint[],
  radius = CORNER_RADIUS
): string {
  if (rawPoints.length === 0) return '';
  if (rawPoints.length === 1) {
    return `M ${roundCoord(rawPoints[0].x)} ${roundCoord(rawPoints[0].y)}`;
  }

  // Deduplicate consecutive identical/near-identical points
  const deduped: BlueprintPoint[] = [rawPoints[0]];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = deduped[deduped.length - 1];
    const curr = rawPoints[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= 0.5) {
      deduped.push(curr);
    }
  }

  // Collapse collinear intermediate vertices
  const pts: BlueprintPoint[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const p = deduped[i];
    if (pts.length >= 2) {
      const a = pts[pts.length - 2];
      const b = pts[pts.length - 1];
      const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - p.x) < 0.5;
      const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - p.y) < 0.5;
      if (sameX || sameY) {
        pts[pts.length - 1] = p;
        continue;
      }
    }
    pts.push(p);
  }

  if (pts.length < 2) {
    return `M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)}`;
  }
  if (pts.length === 2) {
    return `M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)} L ${roundCoord(pts[1].x)} ${roundCoord(pts[1].y)}`;
  }

  const parts: string[] = [`M ${roundCoord(pts[0].x)} ${roundCoord(pts[0].y)}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);

    const r = Math.min(radius, len1 / 2, len2 / 2);
    if (r < 1) {
      parts.push(`L ${roundCoord(curr.x)} ${roundCoord(curr.y)}`);
      continue;
    }

    const sx = curr.x - (dx1 / len1) * r;
    const sy = curr.y - (dy1 / len1) * r;
    const ex = curr.x + (dx2 / len2) * r;
    const ey = curr.y + (dy2 / len2) * r;

    parts.push(
      `L ${roundCoord(sx)} ${roundCoord(sy)} Q ${roundCoord(curr.x)} ${roundCoord(curr.y)} ${roundCoord(ex)} ${roundCoord(ey)}`
    );
  }

  const last = pts[pts.length - 1];
  parts.push(`L ${roundCoord(last.x)} ${roundCoord(last.y)}`);
  return parts.join(' ');
}

function computeSpreadPortOffsets(
  node: BlueprintNode,
  count: number
): number[] {
  if (count <= 0) return [];
  const defaultOffset = Math.min(24, node.height / 2);
  if (count === 1) return [defaultOffset];

  const minOffset = 8;
  const maxOffset = node.isExpanded
    ? Math.max(minOffset, FRAME_HEADER_HEIGHT - 6)
    : Math.max(minOffset, node.height - 8);
  const avail = Math.max(0, maxOffset - minOffset);
  const step = Math.min(PORT_SPACING, count > 1 ? avail / (count - 1) : 0);
  const totalSpan = step * (count - 1);
  let start = defaultOffset - totalSpan / 2;
  if (start < minOffset) start = minOffset;
  if (start + totalSpan > maxOffset) start = Math.max(minOffset, maxOffset - totalSpan);

  const offsets: number[] = [];
  for (let i = 0; i < count; i++) {
    offsets.push(start + i * step);
  }
  return offsets;
}

interface MeasuredSubtree {
  node: BlueprintNode;
  descendantNodes: BlueprintNode[];
  descendantEdges: BlueprintEdge[];
}

interface MeasuredGroup {
  width: number;
  height: number;
  nodes: BlueprintNode[];
  edges: BlueprintEdge[];
}

/**
 * Computes the complete recursive Zoomable Nested Blueprint layout:
 * - Containment (sub_guides) -> spatial nesting inside expandable architectural frames.
 * - Sequence (prerequisites) -> left-to-right directional edges inside each container.
 * - Independent sibling components pack into balanced horizontal shelves.
 */
export function buildBlueprintLayout(options: BlueprintLayoutOptions): BlueprintLayout {
  const { guides, scopes, expandedIds, expandAll } = options;
  const totalGuideCount = guides.length;

  if (totalGuideCount === 0) {
    return {
      nodes: [],
      edges: [],
      maxDepth: 0,
      visibleGuideCount: 0,
      totalGuideCount: 0,
      expandableGuideCount: 0,
      isLargeGraph: false,
      bounds: { width: 640, height: 360 }
    };
  }

  const byId = new Map(guides.map((g) => [g.id, g]));
  const isLargeGraph = totalGuideCount > LARGE_GRAPH_THRESHOLD;

  // Scope level lookup (higher index = higher abstraction)
  const knownScopes = scopes.filter((s) => Boolean(s));
  const extraScopes = Array.from(
    new Set(guides.map((g) => g.scope || 'unscoped').filter((s) => !knownScopes.includes(s)))
  ).sort();
  const bottomToTopScopes = [...extraScopes, ...knownScopes];
  const levelByScope = new Map<string, number>();
  bottomToTopScopes.forEach((s, idx) => levelByScope.set(s, idx));

  // Build deduplicated parent/child adjacency preserving author sub_guides order
  const childrenOf = new Map<string, string[]>();
  const parentsOf = new Map<string, string[]>();

  for (const g of guides) {
    const seenKids = new Set<string>();
    const validKids: string[] = [];
    for (const sg of g.sub_guides || []) {
      if (sg.guide !== g.id && byId.has(sg.guide) && !seenKids.has(sg.guide)) {
        seenKids.add(sg.guide);
        validKids.push(sg.guide);
        if (!parentsOf.has(sg.guide)) parentsOf.set(sg.guide, []);
        parentsOf.get(sg.guide)!.push(g.id);
      }
    }
    if (validKids.length > 0) {
      childrenOf.set(g.id, validKids);
    }
  }

  const expandableGuideCount = childrenOf.size;

  // Determine root guides (any guide with no parent; cycle-safe fallback for cyclic sub_guides)
  const rootIds = guides
    .filter((g) => (parentsOf.get(g.id)?.length ?? 0) === 0)
    .sort((a, b) => {
      const lvlDiff =
        (levelByScope.get(b.scope || 'unscoped') ?? 0) -
        (levelByScope.get(a.scope || 'unscoped') ?? 0);
      return lvlDiff !== 0 ? lvlDiff : a.id.localeCompare(b.id);
    })
    .map((g) => g.id);

  // Ensure guides trapped inside a pure sub_guide cycle still appear at root level
  const reachableFromRoots = new Set<string>();
  const reachQueue = [...rootIds];
  for (const id of rootIds) reachableFromRoots.add(id);
  while (reachQueue.length > 0) {
    const curr = reachQueue.shift()!;
    for (const kid of childrenOf.get(curr) || []) {
      if (!reachableFromRoots.has(kid)) {
        reachableFromRoots.add(kid);
        reachQueue.push(kid);
      }
    }
  }
  const unreached = guides
    .filter((g) => !reachableFromRoots.has(g.id))
    .sort((a, b) => {
      const lvlDiff =
        (levelByScope.get(b.scope || 'unscoped') ?? 0) -
        (levelByScope.get(a.scope || 'unscoped') ?? 0);
      return lvlDiff !== 0 ? lvlDiff : a.id.localeCompare(b.id);
    });
  for (const g of unreached) {
    if (reachableFromRoots.has(g.id)) continue;
    rootIds.push(g.id);
    const q = [g.id];
    reachableFromRoots.add(g.id);
    while (q.length > 0) {
      const curr = q.shift()!;
      for (const kid of childrenOf.get(curr) || []) {
        if (!reachableFromRoots.has(kid)) {
          reachableFromRoots.add(kid);
          q.push(kid);
        }
      }
    }
  }

  function shiftEdges(edges: BlueprintEdge[], dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    for (const e of edges) {
      for (const p of e.points) {
        p.x += dx;
        p.y += dy;
      }
    }
  }

  function shiftGroup(group: MeasuredGroup, dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    for (const n of group.nodes) {
      n.x += dx;
      n.y += dy;
    }
    shiftEdges(group.edges, dx, dy);
  }

  function shiftSubtree(sub: MeasuredSubtree, dx: number, dy: number): void {
    if (dx === 0 && dy === 0) return;
    sub.node.x += dx;
    sub.node.y += dy;
    for (const n of sub.descendantNodes) {
      n.x += dx;
      n.y += dy;
    }
    shiftEdges(sub.descendantEdges, dx, dy);
  }

  function measureNode(
    guideId: string,
    depth: number,
    parentInstanceKey: string | null,
    ancestorSet: Set<string>
  ): MeasuredSubtree {
    const g = byId.get(guideId)!;
    const kids = (childrenOf.get(guideId) || []).filter((cid) => !ancestorSet.has(cid));
    const totalKids = (childrenOf.get(guideId) || []).length;
    const isExpanded = kids.length > 0 && (expandAll || expandedIds.has(guideId));
    const instanceKey = parentInstanceKey ? `${parentInstanceKey}/${guideId}` : `root/${guideId}`;
    const scope = g.scope || 'unscoped';
    const scopeLabel = scope.toUpperCase();
    const parentCount = parentsOf.get(guideId)?.length ?? 0;

    if (!isExpanded) {
      const hasChildren = totalKids > 0;
      const width = hasChildren ? COLLAPSED_WIDTH : LEAF_WIDTH;
      const height = hasChildren ? COLLAPSED_HEIGHT : LEAF_HEIGHT;
      const node: BlueprintNode = {
        instanceKey,
        guideId,
        scope,
        scopeLabel,
        depth,
        x: 0,
        y: 0,
        width,
        height,
        labelLines: wrapBlueprintLabel(guideId, hasChildren ? 20 : 21),
        childCount: totalKids,
        isExpanded: false,
        parentCount,
        parentInstanceKey,
        lineCount: g.line_count || 0,
        prereqCount: (g.prerequisites || []).length
      };
      return { node, descendantNodes: [], descendantEdges: [] };
    }

    const nextAncestors = new Set(ancestorSet);
    nextAncestors.add(guideId);
    const inner = layoutGroup(kids, depth + 1, instanceKey, nextAncestors);

    // Offset inner nodes inside this expanded frame
    const offsetX = FRAME_PAD_X;
    const offsetY = FRAME_HEADER_HEIGHT + FRAME_PAD_TOP;
    shiftGroup(inner, offsetX, offsetY);

    const minFrameWidth = Math.max(COLLAPSED_WIDTH, guideId.length * 7.8 + 110);
    const width = Math.max(minFrameWidth, inner.width + FRAME_PAD_X * 2);
    const height = FRAME_HEADER_HEIGHT + FRAME_PAD_TOP + inner.height + FRAME_PAD_BOTTOM;

    const node: BlueprintNode = {
      instanceKey,
      guideId,
      scope,
      scopeLabel,
      depth,
      x: 0,
      y: 0,
      width,
      height,
      labelLines: [guideId],
      childCount: totalKids,
      isExpanded: true,
      parentCount,
      parentInstanceKey,
      lineCount: g.line_count || 0,
      prereqCount: (g.prerequisites || []).length
    };

    return {
      node,
      descendantNodes: inner.nodes,
      descendantEdges: inner.edges
    };
  }

  function layoutGroup(
    memberIds: string[],
    depth: number,
    containerKey: string,
    ancestorSet: Set<string>
  ): MeasuredGroup {
    if (memberIds.length === 0) {
      return { width: 0, height: 0, nodes: [], edges: [] };
    }

    const memberSet = new Set(memberIds);
    const orderIdx = new Map<string, number>();
    memberIds.forEach((id, i) => orderIdx.set(id, i));

    // Measure every child subtree bottom-up
    const subtreeById = new Map<string, MeasuredSubtree>();
    for (const id of memberIds) {
      subtreeById.set(id, measureNode(id, depth, containerKey === 'root' ? null : containerKey, ancestorSet));
    }

    // Build prerequisite adjacency restricted to this sibling group
    const prevOf = new Map<string, string[]>();
    const nextOf = new Map<string, string[]>();
    const inDegree = new Map<string, number>();
    for (const id of memberIds) {
      prevOf.set(id, []);
      nextOf.set(id, []);
      inDegree.set(id, 0);
    }

    for (const id of memberIds) {
      const g = byId.get(id)!;
      const seenPre = new Set<string>();
      for (const pre of g.prerequisites || []) {
        if (memberSet.has(pre) && pre !== id && !seenPre.has(pre)) {
          seenPre.add(pre);
          prevOf.get(id)!.push(pre);
          nextOf.get(pre)!.push(id);
          inDegree.set(id, (inDegree.get(id) || 0) + 1);
        }
      }
    }

    // Partition into weakly connected components along same-group prerequisite edges
    const visitedComp = new Set<string>();
    interface GroupComponent {
      ids: string[];
      colOf: Map<string, number>;
      rowOf: Map<string, number>;
      colCount: number;
      width: number;
      height: number;
      orderHint: number;
      edges: BlueprintEdge[];
    }
    const components: GroupComponent[] = [];

    for (const id of memberIds) {
      if (visitedComp.has(id)) continue;
      const compIds: string[] = [];
      const q = [id];
      visitedComp.add(id);
      while (q.length > 0) {
        const curr = q.shift()!;
        compIds.push(curr);
        for (const nxt of nextOf.get(curr) || []) {
          if (!visitedComp.has(nxt)) {
            visitedComp.add(nxt);
            q.push(nxt);
          }
        }
        for (const prv of prevOf.get(curr) || []) {
          if (!visitedComp.has(prv)) {
            visitedComp.add(prv);
            q.push(prv);
          }
        }
      }

      compIds.sort((a, b) => (orderIdx.get(a) ?? 0) - (orderIdx.get(b) ?? 0));
      const orderHint = orderIdx.get(compIds[0]) ?? 0;

      // Kahn topological sort + longest-path column rank
      const topoOrder: string[] = [];
      const ready: string[] = [];
      const tempDeg = new Map<string, number>();
      for (const cid of compIds) {
        const d = inDegree.get(cid) || 0;
        tempDeg.set(cid, d);
        if (d === 0) ready.push(cid);
      }

      while (ready.length > 0) {
        ready.sort((a, b) => (orderIdx.get(a) ?? 0) - (orderIdx.get(b) ?? 0));
        const u = ready.shift()!;
        topoOrder.push(u);
        for (const v of nextOf.get(u) || []) {
          const nd = (tempDeg.get(v) || 0) - 1;
          tempDeg.set(v, nd);
          if (nd === 0) ready.push(v);
        }
      }
      for (const cid of compIds) {
        if (!topoOrder.includes(cid)) topoOrder.push(cid);
      }

      const colOf = new Map<string, number>();
      let maxCol = 0;
      for (const cid of topoOrder) {
        let col = 0;
        for (const p of prevOf.get(cid) || []) {
          col = Math.max(col, (colOf.get(p) ?? 0) + 1);
        }
        colOf.set(cid, col);
        if (col > maxCol) maxCol = col;
      }

      // Assign rows per column (branching prereqs stack neatly on rows 0, 1, ...)
      const byCol = new Map<number, string[]>();
      for (const cid of topoOrder) {
        const c = colOf.get(cid) ?? 0;
        if (!byCol.has(c)) byCol.set(c, []);
        byCol.get(c)!.push(cid);
      }

      const rowOf = new Map<string, number>();
      let maxRow = 0;
      for (let c = 0; c <= maxCol; c++) {
        const idsInCol = byCol.get(c) || [];
        const usedRows = new Set<number>();
        const prefRow = new Map<string, number>();
        for (const cid of idsInCol) {
          const prevs = prevOf.get(cid) || [];
          if (prevs.length > 0 && rowOf.has(prevs[0])) {
            prefRow.set(cid, rowOf.get(prevs[0])!);
          } else {
            prefRow.set(cid, 0);
          }
        }
        idsInCol.sort((a, b) => {
          const diff = (prefRow.get(a) ?? 0) - (prefRow.get(b) ?? 0);
          return diff !== 0 ? diff : (orderIdx.get(a) ?? 0) - (orderIdx.get(b) ?? 0);
        });
        for (const cid of idsInCol) {
          let r = prefRow.get(cid) ?? 0;
          while (usedRows.has(r)) r += 1;
          usedRows.add(r);
          rowOf.set(cid, r);
          if (r > maxRow) maxRow = r;
        }
      }

      // Compute variable column widths and row heights inside this component
      const colWidths = new Array<number>(maxCol + 1).fill(0);
      const rowHeights = new Array<number>(maxRow + 1).fill(0);
      for (const cid of compIds) {
        const sub = subtreeById.get(cid)!;
        const c = colOf.get(cid) ?? 0;
        const r = rowOf.get(cid) ?? 0;
        if (sub.node.width > colWidths[c]) colWidths[c] = sub.node.width;
        if (sub.node.height > rowHeights[r]) rowHeights[r] = sub.node.height;
      }

      // Build component edge descriptors and compute spread port offsets per node
      interface EdgePlan {
        idx: number;
        srcId: string;
        dstId: string;
        srcCol: number;
        srcRow: number;
        dstCol: number;
        dstRow: number;
        srcPortOffset: number;
        dstPortOffset: number;
        kind: 'straight' | 'adjacent-jog' | 'gutter';
        vGutter1: number | null; // -1 = left margin, 0..maxCol = right of col c
        vGutter2: number | null;
        hGutter: number | null; // 0 = above row 0, 1..maxRow = between row r-1 and r
      }

      const edgePlans: EdgePlan[] = [];
      for (const cid of compIds) {
        for (const pre of prevOf.get(cid) || []) {
          edgePlans.push({
            idx: edgePlans.length,
            srcId: pre,
            dstId: cid,
            srcCol: colOf.get(pre) ?? 0,
            srcRow: rowOf.get(pre) ?? 0,
            dstCol: colOf.get(cid) ?? 0,
            dstRow: rowOf.get(cid) ?? 0,
            srcPortOffset: 24,
            dstPortOffset: 24,
            kind: 'straight',
            vGutter1: null,
            vGutter2: null,
            hGutter: null
          });
        }
      }

      // Spread outgoing ports ordered by target (row, col) and incoming ports ordered by source (row, col)
      const outgoingByNode = new Map<string, EdgePlan[]>();
      const incomingByNode = new Map<string, EdgePlan[]>();
      for (const ep of edgePlans) {
        if (!outgoingByNode.has(ep.srcId)) outgoingByNode.set(ep.srcId, []);
        outgoingByNode.get(ep.srcId)!.push(ep);
        if (!incomingByNode.has(ep.dstId)) incomingByNode.set(ep.dstId, []);
        incomingByNode.get(ep.dstId)!.push(ep);
      }

      for (const [nid, list] of outgoingByNode) {
        list.sort((a, b) =>
          a.dstRow !== b.dstRow
            ? a.dstRow - b.dstRow
            : a.dstCol !== b.dstCol
              ? a.dstCol - b.dstCol
              : (orderIdx.get(a.dstId) ?? 0) - (orderIdx.get(b.dstId) ?? 0)
        );
        const offsets = computeSpreadPortOffsets(subtreeById.get(nid)!.node, list.length);
        list.forEach((ep, i) => {
          ep.srcPortOffset = offsets[i];
        });
      }

      for (const [nid, list] of incomingByNode) {
        list.sort((a, b) =>
          a.srcRow !== b.srcRow
            ? a.srcRow - b.srcRow
            : a.srcCol !== b.srcCol
              ? a.srcCol - b.srcCol
              : (orderIdx.get(a.srcId) ?? 0) - (orderIdx.get(b.srcId) ?? 0)
        );
        const offsets = computeSpreadPortOffsets(subtreeById.get(nid)!.node, list.length);
        list.forEach((ep, i) => {
          ep.dstPortOffset = offsets[i];
        });
      }

      // Assign gutter channels for every edge so no segment can ever cross a frame
      const vGutterLanes = new Map<number, Array<{ ep: EdgePlan; role: 'exit' | 'entry' | 'jog' }>>();
      const hGutterLanes = new Map<number, EdgePlan[]>();

      const addVLane = (gutterIdx: number, ep: EdgePlan, role: 'exit' | 'entry' | 'jog') => {
        if (!vGutterLanes.has(gutterIdx)) vGutterLanes.set(gutterIdx, []);
        vGutterLanes.get(gutterIdx)!.push({ ep, role });
      };
      const addHLane = (gutterIdx: number, ep: EdgePlan) => {
        if (!hGutterLanes.has(gutterIdx)) hGutterLanes.set(gutterIdx, []);
        hGutterLanes.get(gutterIdx)!.push(ep);
      };

      for (const ep of edgePlans) {
        if (ep.dstCol === ep.srcCol + 1) {
          if (ep.srcRow === ep.dstRow && Math.abs(ep.srcPortOffset - ep.dstPortOffset) < 0.5) {
            ep.kind = 'straight';
          } else {
            ep.kind = 'adjacent-jog';
            ep.vGutter1 = ep.srcCol;
            addVLane(ep.srcCol, ep, 'jog');
          }
        } else {
          // Multi-column forward edge (dstCol > srcCol + 1) or cyclic back-edge (dstCol <= srcCol)
          ep.kind = 'gutter';
          ep.vGutter1 = ep.srcCol;
          ep.vGutter2 = ep.dstCol - 1; // -1 uses left margin when dstCol === 0
          if (ep.srcRow === ep.dstRow) {
            ep.hGutter = ep.srcRow; // horizontal gutter immediately above this row
          } else if (ep.srcRow < ep.dstRow) {
            ep.hGutter = ep.dstRow; // gutter between dstRow - 1 and dstRow
          } else {
            ep.hGutter = ep.dstRow + 1; // gutter between dstRow and dstRow + 1
          }
          addVLane(ep.vGutter1, ep, 'exit');
          addVLane(ep.vGutter2, ep, 'entry');
          addHLane(ep.hGutter, ep);
        }
      }

      // Dynamically size column gaps, row gaps, and outer gutter margins based on lane counts
      const leftLaneCount = vGutterLanes.get(-1)?.length ?? 0;
      const leftMargin =
        leftLaneCount === 0
          ? 0
          : GUTTER_MARGIN + (leftLaneCount - 1) * LANE_SPACING + 10;

      const rightLaneCount = vGutterLanes.get(maxCol)?.length ?? 0;
      const rightMargin =
        rightLaneCount === 0
          ? 0
          : GUTTER_MARGIN + (rightLaneCount - 1) * LANE_SPACING + 10;

      const colGaps = new Array<number>(Math.max(0, maxCol)).fill(COL_GAP);
      for (let c = 0; c < maxCol; c++) {
        const lanes = vGutterLanes.get(c)?.length ?? 0;
        if (lanes > 1) {
          colGaps[c] = Math.max(COL_GAP, GUTTER_MARGIN * 2 + (lanes - 1) * LANE_SPACING);
        }
      }

      const topLaneCount = hGutterLanes.get(0)?.length ?? 0;
      const topMargin =
        topLaneCount === 0
          ? 0
          : GUTTER_MARGIN + (topLaneCount - 1) * LANE_SPACING + 10;

      const rowGaps = new Array<number>(Math.max(0, maxRow)).fill(ROW_GAP);
      for (let r = 1; r <= maxRow; r++) {
        const lanes = hGutterLanes.get(r)?.length ?? 0;
        if (lanes > 1) {
          rowGaps[r - 1] = Math.max(ROW_GAP, GUTTER_MARGIN * 2 + (lanes - 1) * LANE_SPACING);
        }
      }

      const colX = new Array<number>(maxCol + 1).fill(0);
      let accX = leftMargin;
      for (let c = 0; c <= maxCol; c++) {
        colX[c] = accX;
        accX += colWidths[c] + (c < maxCol ? colGaps[c] : 0);
      }
      const compWidth = accX + rightMargin;

      const rowY = new Array<number>(maxRow + 1).fill(0);
      let accY = topMargin;
      for (let r = 0; r <= maxRow; r++) {
        rowY[r] = accY;
        accY += rowHeights[r] + (r < maxRow ? rowGaps[r] : 0);
      }
      const compHeight = accY;

      // Position subtrees inside component's local coordinates
      for (const cid of compIds) {
        const sub = subtreeById.get(cid)!;
        const c = colOf.get(cid) ?? 0;
        const r = rowOf.get(cid) ?? 0;
        shiftSubtree(sub, colX[c], rowY[r]);
      }

      // Compute exact lane X coordinates for each vertical gutter
      const vLaneX = new Map<string, number>();
      for (const [gutterIdx, entries] of vGutterLanes) {
        entries.sort((a, b) => {
          const aSpan = a.ep.dstRow - a.ep.srcRow;
          const bSpan = b.ep.dstRow - b.ep.srcRow;
          if (aSpan !== bSpan) return aSpan - bSpan;
          if (a.ep.srcRow !== b.ep.srcRow) return a.ep.srcRow - b.ep.srcRow;
          return a.ep.idx - b.ep.idx;
        });

        let gutterStart: number;
        let gutterEnd: number;
        if (gutterIdx === -1) {
          gutterStart = 6;
          gutterEnd = colX[0] - GUTTER_MARGIN;
        } else if (gutterIdx >= maxCol) {
          gutterStart = colX[maxCol] + colWidths[maxCol] + GUTTER_MARGIN;
          gutterEnd = compWidth - 6;
        } else {
          gutterStart = colX[gutterIdx] + colWidths[gutterIdx] + GUTTER_MARGIN;
          gutterEnd = colX[gutterIdx + 1] - GUTTER_MARGIN;
        }
        const center = (gutterStart + gutterEnd) / 2;
        const n = entries.length;
        entries.forEach((entry, i) => {
          const x = center + (i - (n - 1) / 2) * LANE_SPACING;
          vLaneX.set(`${entry.ep.idx}:${entry.role}`, x);
        });
      }

      // Compute exact lane Y coordinates for each horizontal gutter
      const hLaneY = new Map<number, number>();
      for (const [gutterIdx, entries] of hGutterLanes) {
        entries.sort((a, b) => {
          const aSpan = Math.abs(a.dstCol - a.srcCol);
          const bSpan = Math.abs(b.dstCol - b.srcCol);
          if (aSpan !== bSpan) return bSpan - aSpan;
          if (a.srcCol !== b.srcCol) return a.srcCol - b.srcCol;
          return a.idx - b.idx;
        });

        let gutterStart: number;
        let gutterEnd: number;
        if (gutterIdx === 0) {
          gutterStart = 6;
          gutterEnd = rowY[0] - GUTTER_MARGIN;
        } else {
          gutterStart = rowY[gutterIdx - 1] + rowHeights[gutterIdx - 1] + GUTTER_MARGIN;
          gutterEnd = rowY[gutterIdx] - GUTTER_MARGIN;
        }
        const center = (gutterStart + gutterEnd) / 2;
        const n = entries.length;
        entries.forEach((ep, i) => {
          const y = center + (i - (n - 1) / 2) * LANE_SPACING;
          hLaneY.set(ep.idx, y);
        });
      }

      // Materialize obstacle-free orthogonal waypoints for every edge in this component
      const compEdges: BlueprintEdge[] = edgePlans.map((ep) => {
        const srcNode = subtreeById.get(ep.srcId)!.node;
        const dstNode = subtreeById.get(ep.dstId)!.node;
        const x1 = srcNode.x + srcNode.width;
        const y1 = srcNode.y + ep.srcPortOffset;
        const x2 = dstNode.x - ARROW_INSET;
        const y2 = dstNode.y + ep.dstPortOffset;

        let points: BlueprintPoint[];
        if (ep.kind === 'straight') {
          points = [
            { x: x1, y: y1 },
            { x: x2, y: y2 }
          ];
        } else if (ep.kind === 'adjacent-jog') {
          const vx = vLaneX.get(`${ep.idx}:jog`) ?? (x1 + x2) / 2;
          points = [
            { x: x1, y: y1 },
            { x: vx, y: y1 },
            { x: vx, y: y2 },
            { x: x2, y: y2 }
          ];
        } else {
          const vx1 = vLaneX.get(`${ep.idx}:exit`) ?? x1 + GUTTER_MARGIN;
          const vx2 = vLaneX.get(`${ep.idx}:entry`) ?? x2 - GUTTER_MARGIN;
          const hy = hLaneY.get(ep.idx) ?? Math.min(y1, y2) - GUTTER_MARGIN;
          points = [
            { x: x1, y: y1 },
            { x: vx1, y: y1 },
            { x: vx1, y: hy },
            { x: vx2, y: hy },
            { x: vx2, y: y2 },
            { x: x2, y: y2 }
          ];
        }

        return {
          id: `bp-edge::${containerKey}::${srcNode.instanceKey}-->${dstNode.instanceKey}`,
          containerKey,
          depth,
          sourceKey: srcNode.instanceKey,
          targetKey: dstNode.instanceKey,
          sourceGuideId: srcNode.guideId,
          targetGuideId: dstNode.guideId,
          points,
          path: ''
        };
      });

      components.push({
        ids: compIds,
        colOf,
        rowOf,
        colCount: maxCol + 1,
        width: compWidth,
        height: compHeight,
        orderHint,
        edges: compEdges
      });
    }

    components.sort((a, b) => a.orderHint - b.orderHint);

    // Pack components horizontally into balanced shelf rows (max MAX_SIBLING_COLS columns per shelf)
    const shelves: GroupComponent[][] = [];
    let currShelf: GroupComponent[] = [];
    let currShelfCols = 0;
    for (const comp of components) {
      if (currShelf.length > 0 && currShelfCols + comp.colCount > MAX_SIBLING_COLS) {
        shelves.push(currShelf);
        currShelf = [comp];
        currShelfCols = comp.colCount;
      } else {
        currShelf.push(comp);
        currShelfCols += comp.colCount;
      }
    }
    if (currShelf.length > 0) shelves.push(currShelf);

    const allNodes: BlueprintNode[] = [];
    const allEdges: BlueprintEdge[] = [];
    let cursorY = 0;
    let maxShelfWidth = 0;

    for (let sIdx = 0; sIdx < shelves.length; sIdx++) {
      const shelf = shelves[sIdx];
      let cursorX = 0;
      let shelfHeight = 0;

      for (let cIdx = 0; cIdx < shelf.length; cIdx++) {
        const comp = shelf[cIdx];
        for (const cid of comp.ids) {
          const sub = subtreeById.get(cid)!;
          shiftSubtree(sub, cursorX, cursorY);
          allNodes.push(sub.node, ...sub.descendantNodes);
          allEdges.push(...sub.descendantEdges);
        }

        shiftEdges(comp.edges, cursorX, cursorY);
        allEdges.push(...comp.edges);

        cursorX += comp.width + (cIdx < shelf.length - 1 ? COL_GAP : 0);
        if (comp.height > shelfHeight) shelfHeight = comp.height;
      }

      if (cursorX > maxShelfWidth) maxShelfWidth = cursorX;
      cursorY += shelfHeight + (sIdx < shelves.length - 1 ? ROW_GAP : 0);
    }

    return {
      width: maxShelfWidth,
      height: cursorY,
      nodes: allNodes,
      edges: allEdges
    };
  }

  const rootGroup = layoutGroup(rootIds, 0, 'root', new Set());

  // Shift entire blueprint by CANVAS_PAD and serialize rounded orthogonal paths in final world coordinates
  shiftGroup(rootGroup, CANVAS_PAD, CANVAS_PAD);

  let maxDepth = 0;
  const visibleGuideIds = new Set<string>();

  for (const n of rootGroup.nodes) {
    if (n.depth > maxDepth) maxDepth = n.depth;
    visibleGuideIds.add(n.guideId);
  }

  const finalEdges: BlueprintEdge[] = rootGroup.edges.map((e) => ({
    ...e,
    path: buildRoundedOrthogonalPath(e.points, CORNER_RADIUS)
  }));

  // Sort nodes by depth ascending so parents paint behind children cleanly
  const sortedNodes = [...rootGroup.nodes].sort((a, b) => a.depth - b.depth);

  return {
    nodes: sortedNodes,
    edges: finalEdges,
    maxDepth,
    visibleGuideCount: visibleGuideIds.size,
    totalGuideCount,
    expandableGuideCount,
    isLargeGraph,
    bounds: {
      width: Math.max(640, rootGroup.width + CANVAS_PAD * 2),
      height: Math.max(360, rootGroup.height + CANVAS_PAD * 2)
    }
  };
}

export type BlueprintWalkDirection = 'left' | 'right' | 'up' | 'down';

/**
 * Graph-first + spatial keyboard navigation across visible blueprint frames.
 */
export function findNextBlueprintGuide(
  layout: BlueprintLayout,
  currentGuideId: string | null,
  direction: BlueprintWalkDirection
): string | null {
  if (layout.nodes.length === 0) return null;

  const curr =
    (currentGuideId ? layout.nodes.find((n) => n.guideId === currentGuideId) : null) ||
    layout.nodes[0];

  const byKey = new Map(layout.nodes.map((n) => [n.instanceKey, n]));
  const currCx = curr.x + curr.width / 2;
  const currCy = curr.y + Math.min(curr.height / 2, 26);

  const pickBest = (
    candidates: BlueprintNode[],
    scoreFn: (n: BlueprintNode) => number
  ): string | null => {
    if (candidates.length === 0) return null;
    let best = candidates[0];
    let bestScore = scoreFn(best);
    for (let i = 1; i < candidates.length; i++) {
      const sc = scoreFn(candidates[i]);
      if (sc < bestScore || (sc === bestScore && candidates[i].guideId < best.guideId)) {
        best = candidates[i];
        bestScore = sc;
      }
    }
    return best.guideId;
  };

  if (direction === 'left') {
    const prereqs = layout.edges
      .filter((e) => e.targetKey === curr.instanceKey)
      .map((e) => byKey.get(e.sourceKey))
      .filter((n): n is BlueprintNode => Boolean(n));
    const hit = pickBest(
      prereqs,
      (n) => Math.abs(n.y - curr.y) * 2 + Math.abs(curr.x - n.x)
    );
    if (hit) return hit;

    const sameParent = layout.nodes.filter(
      (n) =>
        n.parentInstanceKey === curr.parentInstanceKey &&
        n.instanceKey !== curr.instanceKey &&
        n.x + n.width / 2 < currCx - 4
    );
    return pickBest(
      sameParent,
      (n) => Math.abs(n.y - curr.y) * 2.5 + (currCx - (n.x + n.width / 2))
    );
  }

  if (direction === 'right') {
    const deps = layout.edges
      .filter((e) => e.sourceKey === curr.instanceKey)
      .map((e) => byKey.get(e.targetKey))
      .filter((n): n is BlueprintNode => Boolean(n));
    const hit = pickBest(
      deps,
      (n) => Math.abs(n.y - curr.y) * 2 + Math.abs(n.x - curr.x)
    );
    if (hit) return hit;

    const sameParent = layout.nodes.filter(
      (n) =>
        n.parentInstanceKey === curr.parentInstanceKey &&
        n.instanceKey !== curr.instanceKey &&
        n.x + n.width / 2 > currCx + 4
    );
    return pickBest(
      sameParent,
      (n) => Math.abs(n.y - curr.y) * 2.5 + (n.x + n.width / 2 - currCx)
    );
  }

  if (direction === 'up') {
    // Prefer a sibling above in the same container, otherwise step out to parent frame
    const siblingsAbove = layout.nodes.filter(
      (n) =>
        n.parentInstanceKey === curr.parentInstanceKey &&
        n.instanceKey !== curr.instanceKey &&
        n.y < curr.y - 4
    );
    const sibHit = pickBest(
      siblingsAbove,
      (n) => (curr.y - n.y) + Math.abs(n.x + n.width / 2 - currCx) * 1.5
    );
    if (sibHit) return sibHit;

    if (curr.parentInstanceKey) {
      const parent = byKey.get(curr.parentInstanceKey);
      if (parent) return parent.guideId;
    }
    return null;
  }

  // direction === 'down': if expanded with children, step into first child; else sibling below
  if (curr.isExpanded) {
    const children = layout.nodes.filter((n) => n.parentInstanceKey === curr.instanceKey);
    const childHit = pickBest(
      children,
      (n) => n.y + n.x * 0.5
    );
    if (childHit) return childHit;
  }

  const siblingsBelow = layout.nodes.filter(
    (n) =>
      n.parentInstanceKey === curr.parentInstanceKey &&
      n.instanceKey !== curr.instanceKey &&
      n.y > curr.y + 4
  );
  return pickBest(
    siblingsBelow,
    (n) => (n.y - curr.y) + Math.abs(n.x + n.width / 2 - currCx) * 1.5
  );
}
