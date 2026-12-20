export interface MetroSubGuide {
  guide: string;
  adherence?: string;
  segment?: string;
}

export interface MetroGuideInput {
  id: string;
  scope: string;
  line_count: number;
  prerequisites: string[];
  sub_guides: MetroSubGuide[];
}

export interface MetroScopeBand {
  scope: string;
  level: number; // 0 = leaf (bottom), higher = more abstract (top)
  label: string; // e.g. "L3 LESSON"
  color: string;
  colorSoft: string;
  textColor: string;
  railWidth: number;
  yCenter: number; // Y coordinate of primary subTrack 0
  yTop: number;
  yBottom: number;
  subTrackCount: number;
  railStartX: number;
  railEndX: number;
}

export interface MetroStation {
  id: string;
  labelLines: string[];
  scope: string;
  level: number;
  color: string;
  railWidth: number;
  lineCount: number;
  x: number;
  y: number;
  col: number;
  subTrack: number;
  totalChildCount: number;
  hiddenChildCount: number;
  isExpanded: boolean;
  prereqCount: number;
}

export interface MetroRailEdge {
  id: string;
  source: string;
  target: string;
  scope: string;
  color: string;
  railWidth: number;
  path: string;
  chevronX: number;
  chevronY: number;
}

export interface MetroTransferEdge {
  id: string;
  source: string;
  target: string;
  path: string;
  sourceLevel: number;
  targetLevel: number;
}

export interface MetroScopeSummary {
  scope: string;
  level: number;
  label: string;
  color: string;
  totalCount: number;
  visibleCount: number;
  isEnabled: boolean;
}

export interface MetroMapLayout {
  bands: MetroScopeBand[];
  scopeSummaries: MetroScopeSummary[];
  stations: MetroStation[];
  rails: MetroRailEdge[];
  transfers: MetroTransferEdge[];
  visibleGuideCount: number;
  totalGuideCount: number;
  isLargeGraph: boolean;
  bounds: {
    width: number;
    height: number;
  };
}

export interface MetroLayoutOptions {
  guides: MetroGuideInput[];
  scopes: string[];
  enabledScopes?: Set<string> | null;
  expandedStationIds: Set<string>;
  expandAll: boolean;
  localMode?: boolean;
  selectedGuideId: string | null;
  theme?: 'dark' | 'light';
}

export const LARGE_GRAPH_THRESHOLD = 24;
const LEFT_MARGIN = 212;
const RIGHT_MARGIN = 140;
const TOP_MARGIN = 86;
const BOTTOM_MARGIN = 84;
const COL_STEP = 232;
const SUBTRACK_STEP = 88;
const BAND_GAP = 120;

interface MonochromeTierStyle {
  color: string;
  soft: string;
  textColor: string;
  railWidth: number;
}

// Ordered from highest abstraction (index 0 = strongest contrast, thickest rail)
// down to leaf scope (softer warm stone, sleeker rail).
const DARK_MONOCHROME_TIERS: MonochromeTierStyle[] = [
  { color: '#d6cfc2', soft: 'rgba(214, 207, 194, 0.10)', textColor: '#f0ebe1', railWidth: 4.8 },
  { color: '#a8a093', soft: 'rgba(168, 160, 147, 0.09)', textColor: '#d6cfc2', railWidth: 4.0 },
  { color: '#7d766b', soft: 'rgba(125, 118, 107, 0.10)', textColor: '#a8a093', railWidth: 3.3 },
  { color: '#59534a', soft: 'rgba(89, 83, 74, 0.14)', textColor: '#a8a093', railWidth: 2.7 }
];

const LIGHT_MONOCHROME_TIERS: MonochromeTierStyle[] = [
  { color: '#60584e', soft: 'rgba(96, 88, 78, 0.08)', textColor: '#332e28', railWidth: 4.4 },
  { color: '#8a8072', soft: 'rgba(138, 128, 114, 0.08)', textColor: '#4a433b', railWidth: 3.7 },
  { color: '#ada394', soft: 'rgba(173, 163, 148, 0.09)', textColor: '#4a433b', railWidth: 3.1 },
  { color: '#cbc2b3', soft: 'rgba(203, 194, 179, 0.12)', textColor: '#60584e', railWidth: 2.5 }
];

function getTierStyle(
  level: number,
  maxLevel: number,
  theme: 'dark' | 'light' = 'dark'
): MonochromeTierStyle {
  const tiers = theme === 'light' ? LIGHT_MONOCHROME_TIERS : DARK_MONOCHROME_TIERS;
  const depthFromTop = Math.max(0, maxLevel - level);
  const idx = Math.min(depthFromTop, tiers.length - 1);
  return tiers[idx];
}

/**
 * Wraps an exact guide ID cleanly onto up to 2 lines, preferring '-', '_', or space boundaries.
 */
export function wrapStationLabel(id: string, maxCharsPerLine = 18): string[] {
  if (id.length <= maxCharsPerLine) return [id];

  // Find the last separator ('-', '_', ' ') within maxCharsPerLine so we keep the separator on line 1
  let splitIdx = -1;
  for (let i = Math.min(id.length - 1, maxCharsPerLine - 1); i >= Math.floor(maxCharsPerLine * 0.4); i--) {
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
 * Builds a clean 45-degree chamfered horizontal metro rail SVG path.
 */
export function buildMetroRailPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { path: string; chevronX: number; chevronY: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;

  if (Math.abs(dy) < 1) {
    return {
      path: `M ${x1} ${y1} L ${x2} ${y2}`,
      chevronX: x1 + dx * 0.5,
      chevronY: y1
    };
  }

  const absDy = Math.abs(dy);
  const diag = Math.min(absDy, Math.max(14, Math.abs(dx) * 0.35));
  const stub = Math.min(28, Math.max(10, (Math.abs(dx) - diag) * 0.25));

  if (dy > 0) {
    // Forking downward early
    const xStartDiag = x1 + stub;
    const xEndDiag = xStartDiag + diag;
    return {
      path: `M ${x1} ${y1} L ${xStartDiag} ${y1} L ${xEndDiag} ${y2} L ${x2} ${y2}`,
      chevronX: xEndDiag + (x2 - xEndDiag) * 0.5,
      chevronY: y2
    };
  }

  // Merging upward near target
  const xEndDiag = x2 - stub;
  const xStartDiag = xEndDiag - diag;
  return {
    path: `M ${x1} ${y1} L ${xStartDiag} ${y1} L ${xEndDiag} ${y2} L ${x2} ${y2}`,
    chevronX: x1 + (xStartDiag - x1) * 0.5,
    chevronY: y1
  };
}

/**
 * Builds a crisp vertical / 45-degree metro transfer corridor between scope bands.
 */
export function buildTransferPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;

  if (Math.abs(dx) < 2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const dirY = dy >= 0 ? 1 : -1;
  const diag = Math.min(absDx, Math.max(12, absDy * 0.32));
  const midY = y1 + dirY * Math.min(absDy * 0.42, 34);
  const afterDiagY = midY + dirY * diag;
  const xAfterDiag = dx > 0 ? x1 + diag : x1 - diag;

  if (Math.abs(xAfterDiag - x2) < 1) {
    return `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${afterDiagY} L ${x2} ${y2}`;
  }

  // Drop vertically, chamfer 45° onto a horizontal transfer leg, chamfer 45° into target column
  const legDiag = Math.min(diag, absDx * 0.4, Math.max(8, (absDy - 24) * 0.25));
  const yCorner1 = y1 + dirY * Math.max(14, (absDy - legDiag * 2) * 0.45);
  const yHorizontal = yCorner1 + dirY * legDiag;
  const xCorner1 = x1 + (dx > 0 ? legDiag : -legDiag);
  const xCorner2 = x2 - (dx > 0 ? legDiag : -legDiag);
  const yCorner2 = yHorizontal + dirY * legDiag;

  return `M ${x1} ${y1} L ${x1} ${yCorner1} L ${xCorner1} ${yHorizontal} L ${xCorner2} ${yHorizontal} L ${x2} ${yCorner2} L ${x2} ${y2}`;
}

/**
 * Computes the complete 2D Metro Map layout obeying Quest's scope invariants:
 * - Scopes form horizontal stacked tracks (highest abstraction at top, leaves at bottom).
 * - Same-scope prerequisites form horizontal rails with 45° parallel forks/merges.
 * - Sub-guides form vertical/45° transfer corridors stepping down scope tiers.
 */
export function buildMetroMapLayout(options: MetroLayoutOptions): MetroMapLayout {
  const {
    guides,
    scopes,
    enabledScopes,
    expandedStationIds,
    expandAll,
    localMode = false,
    selectedGuideId,
    theme = 'dark'
  } = options;
  const totalGuideCount = guides.length;

  if (totalGuideCount === 0) {
    return {
      bands: [],
      scopeSummaries: [],
      stations: [],
      rails: [],
      transfers: [],
      visibleGuideCount: 0,
      totalGuideCount: 0,
      isLargeGraph: false,
      bounds: { width: 640, height: 360 }
    };
  }

  const byId = new Map(guides.map((g) => [g.id, g]));
  const isLargeGraph = totalGuideCount > LARGE_GRAPH_THRESHOLD;

  // 1. Resolve scope hierarchy (manifest lists leaf -> root, so reverse for top-to-bottom bands)
  const knownScopes = scopes.filter((s) => Boolean(s));
  const extraScopes = Array.from(
    new Set(guides.map((g) => g.scope || 'unscoped').filter((s) => !knownScopes.includes(s)))
  ).sort();
  // Bottom-to-top levels: index 0 = leaf
  const bottomToTopScopes = [...extraScopes, ...knownScopes];
  const levelByScope = new Map<string, number>();
  bottomToTopScopes.forEach((s, idx) => levelByScope.set(s, idx));

  const topToBottomScopes = [...bottomToTopScopes].reverse();

  // Count guides per scope and identify populated scopes (ignore empty manifest scopes)
  const totalCountByScope = new Map<string, number>();
  for (const g of guides) {
    const sc = g.scope || 'unscoped';
    totalCountByScope.set(sc, (totalCountByScope.get(sc) || 0) + 1);
  }
  const populatedTopToBottomScopes = topToBottomScopes.filter(
    (s) => (totalCountByScope.get(s) || 0) > 0
  );
  const maxPopulatedLevel =
    populatedTopToBottomScopes.length > 0
      ? (levelByScope.get(populatedTopToBottomScopes[0]) ?? 0)
      : bottomToTopScopes.length - 1;

  // Determine which scope tracks are fully enabled
  const effectiveEnabledScopes = new Set<string>();
  if (expandAll) {
    for (const s of populatedTopToBottomScopes) effectiveEnabledScopes.add(s);
  } else if (enabledScopes && enabledScopes.size > 0) {
    for (const s of populatedTopToBottomScopes) {
      if (enabledScopes.has(s)) effectiveEnabledScopes.add(s);
    }
  } else if (!isLargeGraph) {
    for (const s of populatedTopToBottomScopes) effectiveEnabledScopes.add(s);
  } else {
    // Large graph default: enable top 2 POPULATED scope tiers
    for (const s of populatedTopToBottomScopes.slice(0, 2)) {
      effectiveEnabledScopes.add(s);
    }
  }

  // 2. Build sub_guides parent/child adjacency
  const childrenOf = new Map<string, string[]>();
  const parentsOf = new Map<string, string[]>();

  for (const g of guides) {
    const validChildren: string[] = [];
    for (const sg of g.sub_guides || []) {
      if (sg.guide !== g.id && byId.has(sg.guide)) {
        validChildren.push(sg.guide);
        if (!parentsOf.has(sg.guide)) parentsOf.set(sg.guide, []);
        parentsOf.get(sg.guide)!.push(g.id);
      }
    }
    if (validChildren.length > 0) {
      childrenOf.set(g.id, validChildren);
    }
  }

  // 3. Determine visible guides via Local Mode OR enabled scope tracks + Progressive Drill-Down
  const visibleSet = new Set<string>();

  if (localMode) {
    const anchorId =
      selectedGuideId && byId.has(selectedGuideId) ? selectedGuideId : guides[0].id;
    const anchorGuide = byId.get(anchorId)!;
    const anchorScope = anchorGuide.scope || 'unscoped';

    visibleSet.add(anchorId);

    // Same-scope upstream prerequisites (transitive)
    const upPreQueue = [anchorId];
    const seenUpPre = new Set<string>([anchorId]);
    while (upPreQueue.length > 0) {
      const curr = upPreQueue.shift()!;
      const currGuide = byId.get(curr);
      if (!currGuide) continue;
      for (const pre of currGuide.prerequisites || []) {
        const preGuide = byId.get(pre);
        if (preGuide && (preGuide.scope || 'unscoped') === anchorScope && !seenUpPre.has(pre)) {
          seenUpPre.add(pre);
          visibleSet.add(pre);
          upPreQueue.push(pre);
        }
      }
    }

    // Same-scope direct downstream dependents
    for (const g of guides) {
      if (
        (g.scope || 'unscoped') === anchorScope &&
        g.id !== anchorId &&
        (g.prerequisites || []).includes(anchorId)
      ) {
        visibleSet.add(g.id);
      }
    }

    // Vertical ancestors (upward parent chain)
    const upParentQueue = [anchorId];
    const seenParents = new Set<string>([anchorId]);
    while (upParentQueue.length > 0) {
      const curr = upParentQueue.shift()!;
      for (const pId of parentsOf.get(curr) || []) {
        visibleSet.add(pId);
        if (!seenParents.has(pId)) {
          seenParents.add(pId);
          upParentQueue.push(pId);
        }
      }
    }

    // Vertical direct sub_guides below the anchor
    for (const childId of childrenOf.get(anchorId) || []) {
      visibleSet.add(childId);
    }
  } else if (expandAll) {
    for (const g of guides) visibleSet.add(g.id);
  } else {
    for (const g of guides) {
      const sc = g.scope || 'unscoped';
      if (effectiveEnabledScopes.has(sc)) {
        visibleSet.add(g.id);
      }
    }

    // Reveal sub-guides of explicitly expanded stations (BFS downward)
    const queue = Array.from(expandedStationIds).filter((id) => byId.has(id));
    const visitedExpand = new Set<string>(queue);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      visibleSet.add(curr);
      for (const childId of childrenOf.get(curr) || []) {
        visibleSet.add(childId);
        if (expandedStationIds.has(childId) && !visitedExpand.has(childId)) {
          visitedExpand.add(childId);
          queue.push(childId);
        }
      }
    }

    // Ensure selected guide, its ancestors, and its direct sub-guides are always visible
    if (selectedGuideId && byId.has(selectedGuideId)) {
      visibleSet.add(selectedGuideId);
      for (const childId of childrenOf.get(selectedGuideId) || []) {
        visibleSet.add(childId);
      }
      const upQueue = [selectedGuideId];
      const seenUp = new Set<string>([selectedGuideId]);
      while (upQueue.length > 0) {
        const curr = upQueue.shift()!;
        for (const pId of parentsOf.get(curr) || []) {
          visibleSet.add(pId);
          if (!seenUp.has(pId)) {
            seenUp.add(pId);
            upQueue.push(pId);
          }
        }
      }
    }
  }

  // 4. Layout each scope band top-to-bottom
  const colOf = new Map<string, number>();
  const subTrackOf = new Map<string, number>();
  const bandStationsMap = new Map<string, MetroGuideInput[]>();

  // Only include scope bands that have at least one visible guide
  const activeTopToBottomScopes = topToBottomScopes.filter((scopeName) =>
    guides.some((g) => visibleSet.has(g.id) && (g.scope || 'unscoped') === scopeName)
  );

  for (const scopeName of activeTopToBottomScopes) {
    const bandGuides = guides
      .filter((g) => visibleSet.has(g.id) && (g.scope || 'unscoped') === scopeName)
      .sort((a, b) => a.id.localeCompare(b.id));
    bandStationsMap.set(scopeName, bandGuides);

    const bandIdSet = new Set(bandGuides.map((g) => g.id));
    const inDegree = new Map<string, number>();
    const sameScopeNext = new Map<string, string[]>();
    const sameScopePrev = new Map<string, string[]>();

    for (const g of bandGuides) {
      inDegree.set(g.id, 0);
      sameScopeNext.set(g.id, []);
      sameScopePrev.set(g.id, []);
    }

    for (const g of bandGuides) {
      for (const pre of g.prerequisites || []) {
        if (bandIdSet.has(pre) && pre !== g.id) {
          sameScopeNext.get(pre)!.push(g.id);
          sameScopePrev.get(g.id)!.push(pre);
          inDegree.set(g.id, (inDegree.get(g.id) || 0) + 1);
        }
      }
    }

    // Kahn topological sort + longest-path column rank
    const topoOrder: string[] = [];
    const ready: string[] = [];
    for (const g of bandGuides) {
      if ((inDegree.get(g.id) || 0) === 0) ready.push(g.id);
    }

    const tempInDegree = new Map(inDegree);
    while (ready.length > 0) {
      ready.sort();
      const u = ready.shift()!;
      topoOrder.push(u);
      for (const v of sameScopeNext.get(u) || []) {
        const d = (tempInDegree.get(v) || 0) - 1;
        tempInDegree.set(v, d);
        if (d === 0) ready.push(v);
      }
    }
    // Append any remaining cycle nodes deterministically
    for (const g of bandGuides) {
      if (!topoOrder.includes(g.id)) topoOrder.push(g.id);
    }

    // Assign column indices, gently aligning roots beneath their visible parent's column
    for (const id of topoOrder) {
      const prevs = sameScopePrev.get(id) || [];
      let col = 0;
      for (const p of prevs) {
        col = Math.max(col, (colOf.get(p) ?? 0) + 1);
      }

      if (prevs.length === 0) {
        const parentCols = (parentsOf.get(id) || [])
          .filter((pid) => colOf.has(pid))
          .map((pid) => colOf.get(pid)!);
        if (parentCols.length > 0) {
          const avgParentCol = Math.floor(
            parentCols.reduce((sum, c) => sum + c, 0) / parentCols.length
          );
          col = Math.max(col, avgParentCol);
        }
      }
      colOf.set(id, col);
    }

    // Assign parallel sub-tracks (rows) per column to keep main lines straight and fork branches cleanly
    const byCol = new Map<number, string[]>();
    for (const id of topoOrder) {
      const c = colOf.get(id) ?? 0;
      if (!byCol.has(c)) byCol.set(c, []);
      byCol.get(c)!.push(id);
    }

    const sortedCols = Array.from(byCol.keys()).sort((a, b) => a - b);
    for (const c of sortedCols) {
      const colIds = byCol.get(c)!;
      const usedTracks = new Set<number>();

      // Order nodes in column by preferred subTrack (primary predecessor's track, else parent order)
      const preferredTrack = new Map<string, number>();
      for (const id of colIds) {
        const prevs = sameScopePrev.get(id) || [];
        if (prevs.length > 0 && subTrackOf.has(prevs[0])) {
          preferredTrack.set(id, subTrackOf.get(prevs[0])!);
        } else {
          preferredTrack.set(id, 0);
        }
      }

      colIds.sort((a, b) => {
        const diff = (preferredTrack.get(a) ?? 0) - (preferredTrack.get(b) ?? 0);
        return diff !== 0 ? diff : a.localeCompare(b);
      });

      for (const id of colIds) {
        let track = preferredTrack.get(id) ?? 0;
        while (usedTracks.has(track)) {
          track += 1;
        }
        usedTracks.add(track);
        subTrackOf.set(id, track);
      }
    }
  }

  // 5. Compute pixel coordinates for bands and stations
  const bands: MetroScopeBand[] = [];
  const stationById = new Map<string, MetroStation>();
  const stations: MetroStation[] = [];

  let currentY = TOP_MARGIN;
  let maxX = LEFT_MARGIN + COL_STEP;

  for (const scopeName of activeTopToBottomScopes) {
    const bandGuides = bandStationsMap.get(scopeName) || [];
    const level = levelByScope.get(scopeName) ?? 0;
    const { color, soft, textColor, railWidth } = getTierStyle(level, maxPopulatedLevel, theme);

    let maxSubTrack = 0;
    let minCol = Infinity;
    let maxCol = 0;

    for (const g of bandGuides) {
      const st = subTrackOf.get(g.id) ?? 0;
      const c = colOf.get(g.id) ?? 0;
      if (st > maxSubTrack) maxSubTrack = st;
      if (c < minCol) minCol = c;
      if (c > maxCol) maxCol = c;
    }

    const subTrackCount = maxSubTrack + 1;
    const yTop = currentY;
    const yBottom = currentY + maxSubTrack * SUBTRACK_STEP;

    for (const g of bandGuides) {
      const c = colOf.get(g.id) ?? 0;
      const st = subTrackOf.get(g.id) ?? 0;
      const x = LEFT_MARGIN + c * COL_STEP;
      const y = yTop + st * SUBTRACK_STEP;
      if (x > maxX) maxX = x;

      const allKids = childrenOf.get(g.id) || [];
      const hiddenKids = allKids.filter((cid) => !visibleSet.has(cid));
      const isExpanded =
        allKids.length > 0 && (expandAll || !isLargeGraph || hiddenKids.length === 0);

      const station: MetroStation = {
        id: g.id,
        labelLines: wrapStationLabel(g.id),
        scope: scopeName,
        level,
        color,
        railWidth,
        lineCount: g.line_count,
        x,
        y,
        col: c,
        subTrack: st,
        totalChildCount: allKids.length,
        hiddenChildCount: hiddenKids.length,
        isExpanded,
        prereqCount: (g.prerequisites || []).length
      };
      stations.push(station);
      stationById.set(g.id, station);
    }

    const railStartX = LEFT_MARGIN - 42;
    const railEndX = LEFT_MARGIN + maxCol * COL_STEP + 60;

    bands.push({
      scope: scopeName,
      level,
      label: `L${level} ${scopeName.toUpperCase()}`,
      color,
      colorSoft: soft,
      textColor,
      railWidth,
      yCenter: yTop,
      yTop,
      yBottom,
      subTrackCount,
      railStartX,
      railEndX
    });

    currentY = yBottom + BAND_GAP;
  }

  // 6. Build horizontal same-scope prerequisite rails
  const rails: MetroRailEdge[] = [];
  for (const st of stations) {
    const g = byId.get(st.id);
    if (!g) continue;
    for (const pre of g.prerequisites || []) {
      const src = stationById.get(pre);
      if (!src || src.id === st.id || src.scope !== st.scope) continue;
      const { path, chevronX, chevronY } = buildMetroRailPath(src.x, src.y, st.x, st.y);
      rails.push({
        id: `rail::${src.id}-->${st.id}`,
        source: src.id,
        target: st.id,
        scope: st.scope,
        color: st.color,
        railWidth: st.railWidth,
        path,
        chevronX,
        chevronY
      });
    }
  }

  // 7. Build vertical sub-guide transfer corridors
  const transfers: MetroTransferEdge[] = [];
  for (const st of stations) {
    for (const childId of childrenOf.get(st.id) || []) {
      const dst = stationById.get(childId);
      if (!dst || dst.id === st.id) continue;
      transfers.push({
        id: `transfer::${st.id}-->${dst.id}`,
        source: st.id,
        target: dst.id,
        path: buildTransferPath(st.x, st.y, dst.x, dst.y),
        sourceLevel: st.level,
        targetLevel: dst.level
      });
    }
  }

  const scopeSummaries: MetroScopeSummary[] = populatedTopToBottomScopes.map((scopeName) => {
    const level = levelByScope.get(scopeName) ?? 0;
    const { color } = getTierStyle(level, maxPopulatedLevel, theme);
    const totalCount = totalCountByScope.get(scopeName) || 0;
    const visibleCount = (bandStationsMap.get(scopeName) || []).length;
    return {
      scope: scopeName,
      level,
      label: `L${level} ${scopeName}`,
      color,
      totalCount,
      visibleCount,
      isEnabled: effectiveEnabledScopes.has(scopeName)
    };
  });

  return {
    bands,
    scopeSummaries,
    stations,
    rails,
    transfers,
    visibleGuideCount: stations.length,
    totalGuideCount,
    isLargeGraph,
    bounds: {
      width: Math.max(720, maxX + RIGHT_MARGIN),
      height: Math.max(360, currentY - BAND_GAP + BOTTOM_MARGIN)
    }
  };
}

export type MetroWalkDirection = 'left' | 'right' | 'up' | 'down';

/**
 * Graph-first keyboard walking with spatial fallback:
 * - left/right prefer same-scope prerequisite/dependent rails, falling back to nearest station in that direction on the same scope band.
 * - up/down prefer vertical sub_guide parent/child transfers, falling back to nearest station above/below.
 */
export function findNextMetroStation(
  layout: MetroMapLayout,
  currentId: string | null,
  direction: MetroWalkDirection
): string | null {
  if (layout.stations.length === 0) return null;
  const byId = new Map(layout.stations.map((s) => [s.id, s]));
  if (!currentId || !byId.has(currentId)) {
    return layout.stations[0].id;
  }

  const curr = byId.get(currentId)!;

  const pickBest = (
    candidates: MetroStation[],
    scoreFn: (s: MetroStation) => number
  ): string | null => {
    if (candidates.length === 0) return null;
    let best = candidates[0];
    let bestScore = scoreFn(best);
    for (let i = 1; i < candidates.length; i++) {
      const sc = scoreFn(candidates[i]);
      if (sc < bestScore || (sc === bestScore && candidates[i].id < best.id)) {
        best = candidates[i];
        bestScore = sc;
      }
    }
    return best.id;
  };

  if (direction === 'left') {
    const prereqTargets = layout.rails
      .filter((r) => r.target === curr.id)
      .map((r) => byId.get(r.source))
      .filter((s): s is MetroStation => Boolean(s));
    const graphHit = pickBest(
      prereqTargets,
      (s) => Math.abs(s.y - curr.y) * 2 + Math.abs(curr.x - s.x)
    );
    if (graphHit) return graphHit;

    const spatial = layout.stations.filter((s) => s.scope === curr.scope && s.x < curr.x - 1);
    return pickBest(spatial, (s) => Math.abs(s.y - curr.y) * 2.5 + (curr.x - s.x));
  }

  if (direction === 'right') {
    const depTargets = layout.rails
      .filter((r) => r.source === curr.id)
      .map((r) => byId.get(r.target))
      .filter((s): s is MetroStation => Boolean(s));
    const graphHit = pickBest(
      depTargets,
      (s) => Math.abs(s.y - curr.y) * 2 + Math.abs(s.x - curr.x)
    );
    if (graphHit) return graphHit;

    const spatial = layout.stations.filter((s) => s.scope === curr.scope && s.x > curr.x + 1);
    return pickBest(spatial, (s) => Math.abs(s.y - curr.y) * 2.5 + (s.x - curr.x));
  }

  if (direction === 'up') {
    const parents = layout.transfers
      .filter((t) => t.target === curr.id)
      .map((t) => byId.get(t.source))
      .filter((s): s is MetroStation => Boolean(s));
    const graphHit = pickBest(
      parents,
      (s) => Math.abs(s.x - curr.x) * 2 + Math.abs(curr.y - s.y)
    );
    if (graphHit) return graphHit;

    const spatial = layout.stations.filter((s) => s.y < curr.y - 1);
    return pickBest(spatial, (s) => (curr.y - s.y) + Math.abs(s.x - curr.x) * 1.5);
  }

  // direction === 'down'
  const children = layout.transfers
    .filter((t) => t.source === curr.id)
    .map((t) => byId.get(t.target))
    .filter((s): s is MetroStation => Boolean(s));
  const graphHit = pickBest(
    children,
    (s) => Math.abs(s.x - curr.x) * 2 + Math.abs(s.y - curr.y)
  );
  if (graphHit) return graphHit;

  const spatial = layout.stations.filter((s) => s.y > curr.y + 1);
  return pickBest(spatial, (s) => (s.y - curr.y) + Math.abs(s.x - curr.x) * 1.5);
}
