import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import {
  buildMetroMapLayout,
  findNextMetroStation,
  type MetroGuideInput,
  type MetroScopeBand,
  type MetroStation,
  type MetroWalkDirection
} from '../../stores/metroMapLayout';
import MetroEdgePopover from './MetroEdgePopover';

interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

const MIN_ZOOM = 0.08;
const MAX_ZOOM = 2.4;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const MetroMapView = observer(function MetroMapView() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const graph = studio.graph;
  const guides: MetroGuideInput[] = useMemo(
    () =>
      (graph?.guides || []).map((g) => ({
        id: g.id,
        scope: g.scope || '',
        line_count: g.line_count || 0,
        prerequisites: g.prerequisites || [],
        sub_guides: g.sub_guides || []
      })),
    [graph]
  );

  const scopes = useMemo(() => graph?.scopes || [], [graph]);
  const selectedGuideId = studio.selectedGuideId || null;
  const graphKey = `${studio.graphDir}::${guides.length}`;
  const hasPersistedState = studio.metroMapGraphKey === graphKey;

  const [transform, setTransformState] = useState<ViewportTransform>(
    () => (hasPersistedState && studio.metroMapTransform) || { x: 24, y: 24, scale: 1 }
  );
  const [isPanning, setIsPanning] = useState(false);
  const [enabledScopes, setEnabledScopesState] = useState<Set<string> | null>(() =>
    hasPersistedState && studio.metroMapEnabledScopes
      ? new Set(studio.metroMapEnabledScopes)
      : null
  );
  const [expandedStationIds, setExpandedStationIdsState] = useState<Set<string>>(() =>
    hasPersistedState ? new Set(studio.metroMapExpandedStationIds) : new Set()
  );
  const [expandAll, setExpandAllState] = useState<boolean>(() =>
    hasPersistedState ? studio.metroMapExpandAll : false
  );
  const [localMode, setLocalModeState] = useState<boolean>(() =>
    hasPersistedState ? studio.metroMapLocalMode : true
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ guideId: string; x: number; y: number } | null>(
    null
  );
  const [edgePopover, setEdgePopover] = useState<{ guideId: string; x: number; y: number } | null>(
    null
  );
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  const setTransform = useCallback(
    (next: ViewportTransform | ((prev: ViewportTransform) => ViewportTransform)) => {
      setTransformState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        studio.metroMapTransform = resolved;
        return resolved;
      });
    },
    []
  );

  const setEnabledScopes = useCallback((next: Set<string> | null) => {
    setEnabledScopesState(next);
    studio.metroMapEnabledScopes = next ? Array.from(next) : null;
  }, []);

  const setExpandedStationIds = useCallback(
    (next: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      setExpandedStationIdsState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        studio.metroMapExpandedStationIds = Array.from(resolved);
        return resolved;
      });
    },
    []
  );

  const setExpandAll = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setExpandAllState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      studio.metroMapExpandAll = resolved;
      return resolved;
    });
  }, []);

  const setLocalMode = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setLocalModeState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      studio.metroMapLocalMode = resolved;
      return resolved;
    });
  }, []);

  const pendingFitRef = useRef<boolean>(!hasPersistedState || !studio.metroMapTransform);
  const transformRef = useRef<ViewportTransform>(transform);
  transformRef.current = transform;
  const animFrameRef = useRef<number | null>(null);
  const skipNextAutoPanIdRef = useRef<string | null>(null);
  const prevSelectedIdRef = useRef<string | null>(
    hasPersistedState ? studio.metroMapLastSelectedGuideId : selectedGuideId
  );

  const cancelAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
  }, []);

  useEffect(() => () => cancelAnimation(), [cancelAnimation]);

  const animateToTransform = useCallback(
    (target: ViewportTransform, durationMs = 200) => {
      cancelAnimation();
      const start = transformRef.current;
      if (
        durationMs <= 0 ||
        (Math.abs(start.x - target.x) < 0.5 &&
          Math.abs(start.y - target.y) < 0.5 &&
          Math.abs(start.scale - target.scale) < 0.002)
      ) {
        setTransform(target);
        return;
      }

      const t0 = performance.now();
      const step = (now: number) => {
        const raw = Math.min(1, (now - t0) / durationMs);
        const eased = 1 - Math.pow(1 - raw, 3); // cubic ease-out
        setTransform({
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
          scale: start.scale + (target.scale - start.scale) * eased
        });
        if (raw < 1) {
          animFrameRef.current = requestAnimationFrame(step);
        } else {
          animFrameRef.current = null;
        }
      };
      animFrameRef.current = requestAnimationFrame(step);
    },
    [cancelAnimation]
  );

  // Reset map state only when switching to a different workspace/graph
  useEffect(() => {
    if (studio.metroMapGraphKey === graphKey) return;
    studio.resetMetroMapState(graphKey);
    setEnabledScopesState(null);
    setExpandedStationIdsState(new Set());
    setExpandAllState(false);
    setLocalModeState(true);
    setHoveredId(null);
    pendingFitRef.current = true;
  }, [graphKey]);

  const theme = studio.theme;
  const palette =
    theme === 'light'
      ? {
          dotGrid: '#ddd6c7',
          canvasBg: '#f6f2ea',
          activeStroke: '#1f6b50',
          activeTransferStroke: '#1f6b50',
          activeHalo: '#1f6b50',
          activeHaloOpacity: 0.14,
          activeRailHaloPad: 4,
          activeRailWidthBump: 0.8,
          activeTransferHaloWidth: 5,
          activeTransferWidth: 2.2,
          inactiveTransferStroke: '#cfc7b8',
          inactiveTransferOpacity: 0.72,
          inactiveTransferDimOpacity: 0.28,
          pillFill: '#fcfaf5',
          pillSelectedFill: '#e6f0eb',
          pillStroke: '#cfc7b8',
          pillHoverStroke: '#7a7165',
          pillSelectedStroke: '#1f6b50',
          pillText: '#332e28',
          pillActiveText: '#16523d',
          badgeFillCollapsed: '#e6dfd2',
          badgeFillExpanded: '#fcfaf5',
          badgeStrokeCollapsed: '#9c9282',
          badgeStrokeExpanded: '#cfc7b8',
          badgeTextCollapsed: '#332e28',
          badgeTextExpanded: '#60584e'
        }
      : {
          dotGrid: '#2d2924',
          canvasBg: '#12110f',
          activeStroke: '#6fb396',
          activeTransferStroke: '#8dc9af',
          activeHalo: '#6fb396',
          activeHaloOpacity: 0.18,
          activeRailHaloPad: 6,
          activeRailWidthBump: 1.2,
          activeTransferHaloWidth: 6,
          activeTransferWidth: 2.6,
          inactiveTransferStroke: '#504940',
          inactiveTransferOpacity: 0.45,
          inactiveTransferDimOpacity: 0.18,
          pillFill: '#181614',
          pillSelectedFill: '#1e2b25',
          pillStroke: '#2d2924',
          pillHoverStroke: '#7d766b',
          pillSelectedStroke: '#6fb396',
          pillText: '#ded7c9',
          pillActiveText: '#f0ebe1',
          badgeFillCollapsed: '#272420',
          badgeFillExpanded: '#181614',
          badgeStrokeCollapsed: '#a8a093',
          badgeStrokeExpanded: '#3f3a34',
          badgeTextCollapsed: '#f0ebe1',
          badgeTextExpanded: '#a8a093'
        };

  const layout = useMemo(
    () =>
      buildMetroMapLayout({
        guides,
        scopes,
        enabledScopes,
        expandedStationIds,
        expandAll,
        localMode,
        selectedGuideId,
        theme
      }),
    [guides, scopes, enabledScopes, expandedStationIds, expandAll, localMode, selectedGuideId, theme]
  );

  const fitToView = useCallback(
    (animate = false) => {
      const el = containerRef.current;
      if (!el || layout.stations.length === 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const pad = 40;
      const availW = Math.max(120, rect.width - pad * 2);
      const availH = Math.max(120, rect.height - pad * 2);
      const scale = clamp(
        Math.min(availW / layout.bounds.width, availH / layout.bounds.height, 1.15),
        MIN_ZOOM,
        MAX_ZOOM
      );
      const x = (rect.width - layout.bounds.width * scale) / 2;
      const y = (rect.height - layout.bounds.height * scale) / 2;
      animateToTransform({ x, y, scale }, animate ? 220 : 0);
    },
    [layout.bounds.width, layout.bounds.height, layout.stations.length, animateToTransform]
  );

  const centerOnStation = useCallback(
    (stationId: string, animate = true) => {
      const el = containerRef.current;
      const st = layout.stations.find((s) => s.id === stationId);
      if (!el || !st) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const scale = transformRef.current.scale;
      // Offset slightly right of center to leave room for the sticky left scope pills
      const targetX = rect.width * 0.52 - st.x * scale;
      const targetY = rect.height * 0.52 - st.y * scale;
      animateToTransform({ x: targetX, y: targetY, scale }, animate ? 200 : 0);
    },
    [layout.stations, animateToTransform]
  );

  const fitBandToView = useCallback(
    (band: MetroScopeBand) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const bandStations = layout.stations.filter((s) => s.scope === band.scope);
      if (bandStations.length === 0) return;

      const minX = Math.min(...bandStations.map((s) => s.x)) - 140;
      const maxX = Math.max(...bandStations.map((s) => s.x)) + 140;
      const bandWidth = Math.max(360, maxX - minX);
      const bandHeight = Math.max(150, band.yBottom - band.yTop + 140);
      const leftPad = 160;
      const availW = Math.max(160, rect.width - leftPad - 40);
      const availH = Math.max(140, rect.height - 80);

      const scale = clamp(Math.min(availW / bandWidth, availH / bandHeight, 1.15), MIN_ZOOM, MAX_ZOOM);
      const centerX = (minX + maxX) / 2;
      const centerY = (band.yTop + band.yBottom) / 2;
      const targetX = leftPad + availW / 2 - centerX * scale;
      const targetY = rect.height / 2 - centerY * scale;
      animateToTransform({ x: targetX, y: targetY, scale }, 220);
    },
    [layout.stations, animateToTransform]
  );

  // Refit smoothly when walking to a new station in Local mode (including from the left sidebar)
  useEffect(() => {
    if (localMode && selectedGuideId && selectedGuideId !== prevSelectedIdRef.current) {
      pendingFitRef.current = true;
    }
  }, [localMode, selectedGuideId]);

  // Refit cleanly after layout updates when requested (initial load, Expand All, or scope toggles)
  useEffect(() => {
    if (pendingFitRef.current && layout.stations.length > 0) {
      pendingFitRef.current = false;
      const frame = requestAnimationFrame(() => fitToView(false));
      return () => cancelAnimationFrame(frame);
    }
  }, [layout.bounds.width, layout.bounds.height, layout.stations.length, selectedGuideId, fitToView]);

  // Smooth auto-pan when selection changes externally (sidebar / Ctrl+P) or via keyboard walking
  useEffect(() => {
    const prev = prevSelectedIdRef.current;
    prevSelectedIdRef.current = selectedGuideId;
    studio.metroMapLastSelectedGuideId = selectedGuideId;
    if (!selectedGuideId || selectedGuideId === prev) return;

    if (skipNextAutoPanIdRef.current === selectedGuideId) {
      skipNextAutoPanIdRef.current = null;
      return;
    }

    if (!localMode && !pendingFitRef.current) {
      const frame = requestAnimationFrame(() => centerOnStation(selectedGuideId, true));
      return () => cancelAnimationFrame(frame);
    }
  }, [selectedGuideId, localMode, centerOnStation]);

  // Keyboard walking (arrows), Enter to read, L for Local mode, F to Fit
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        studio.showCommandPalette ||
        studio.showNewGraphModal ||
        studio.showSettingsModal ||
        studio.showHealthDrawer ||
        studio.showNewGuideModal ||
        studio.lifecycleModal ||
        studio.pendingUnsavedGuard ||
        contextMenu ||
        edgePopover ||
        studio.workspaceMode !== 'graph' ||
        studio.graphCenterView !== 'map'
      ) {
        return;
      }
      if (
        studio.rightPaneOpen &&
        studio.activeRightTab === 'practice' &&
        studio.practiceSession.stage === 'running'
      ) {
        return;
      }

      const active = document.activeElement;
      if (active) {
        const tag = active.tagName.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          tag === 'select' ||
          tag === 'math-field' ||
          (active as HTMLElement).isContentEditable
        ) {
          return;
        }
      }

      let dir: MetroWalkDirection | null = null;
      if (e.key === 'ArrowLeft') dir = 'left';
      else if (e.key === 'ArrowRight') dir = 'right';
      else if (e.key === 'ArrowUp') dir = 'up';
      else if (e.key === 'ArrowDown') dir = 'down';

      if (dir) {
        const nextId = findNextMetroStation(layout, selectedGuideId, dir);
        if (nextId && nextId !== selectedGuideId) {
          e.preventDefault();
          void studio.selectGuide(nextId);
        }
        return;
      }

      if (e.key === 'Enter' && selectedGuideId) {
        e.preventDefault();
        studio.setGraphCenterView('reader');
        return;
      }

      if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setLocalMode((prev) => !prev);
        pendingFitRef.current = true;
        return;
      }

      if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        fitToView(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [layout, selectedGuideId, fitToView, contextMenu, edgePopover]);

  // Fast highlight calculation on hover or selection (no layout recompute)
  const activeAnchorId = hoveredId || selectedGuideId;

  const { highlightedStations, highlightedRails, highlightedTransfers } = useMemo(() => {
    const hStations = new Set<string>();
    const hRails = new Set<string>();
    const hTransfers = new Set<string>();

    if (!activeAnchorId) {
      return {
        highlightedStations: hStations,
        highlightedRails: hRails,
        highlightedTransfers: hTransfers
      };
    }

    hStations.add(activeAnchorId);

    // Same-scope upstream prerequisites (transitive) + direct downstream
    const byTargetRail = new Map<string, typeof layout.rails>();
    for (const r of layout.rails) {
      if (!byTargetRail.has(r.target)) byTargetRail.set(r.target, []);
      byTargetRail.get(r.target)!.push(r);
      if (r.source === activeAnchorId) {
        hRails.add(r.id);
        hStations.add(r.target);
      }
    }

    const upQueue = [activeAnchorId];
    const seenUp = new Set<string>([activeAnchorId]);
    while (upQueue.length > 0) {
      const curr = upQueue.shift()!;
      for (const r of byTargetRail.get(curr) || []) {
        hRails.add(r.id);
        hStations.add(r.source);
        if (!seenUp.has(r.source)) {
          seenUp.add(r.source);
          upQueue.push(r.source);
        }
      }
    }

    // Direct vertical sub-guide transfers (both parent -> anchor and anchor -> children)
    for (const t of layout.transfers) {
      if (t.source === activeAnchorId || t.target === activeAnchorId) {
        hTransfers.add(t.id);
        hStations.add(t.source);
        hStations.add(t.target);
      }
    }

    return {
      highlightedStations: hStations,
      highlightedRails: hRails,
      highlightedTransfers: hTransfers
    };
  }, [activeAnchorId, layout.rails, layout.transfers]);

  const hasActiveHighlight = Boolean(activeAnchorId) && highlightedStations.size > 0;

  // Pointer pan handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest('[data-metro-interactive="true"]')) return;
    cancelAnimation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: transformRef.current.x,
      origY: transformRef.current.y
    };
    setIsPanning(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setTransform((prev) => ({
      ...prev,
      x: dragRef.current.origX + dx,
      y: dragRef.current.origY + dy
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsPanning(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Cursor-centered wheel zoom
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    cancelAnimation();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    setTransform((prev) => {
      const nextScale = clamp(prev.scale * factor, MIN_ZOOM, MAX_ZOOM);
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cursorX - (cursorX - prev.x) * ratio,
        y: cursorY - (cursorY - prev.y) * ratio
      };
    });
  };

  const zoomBy = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((prev) => {
      const nextScale = clamp(prev.scale * factor, MIN_ZOOM, MAX_ZOOM);
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio
      };
    });
  };

  const handleStationClick = (station: MetroStation) => {
    // Keep camera steady when directly clicking visible stations in full mode
    if (!localMode) {
      skipNextAutoPanIdRef.current = station.id;
    }
    void studio.selectGuide(station.id);
    if (localMode) {
      pendingFitRef.current = true;
      return;
    }
    if (layout.isLargeGraph && !expandAll && station.totalChildCount > 0) {
      setExpandedStationIds((prev) => {
        if (prev.has(station.id)) return prev;
        const next = new Set(prev);
        next.add(station.id);
        return next;
      });
    }
  };

  const handleStationDoubleClick = (station: MetroStation) => {
    void studio.selectGuide(station.id);
    studio.setGraphCenterView('reader');
  };

  const handleToggleStationExpand = (e: React.MouseEvent, stationId: string) => {
    e.stopPropagation();
    if (expandAll) {
      setExpandAll(false);
    }
    setExpandedStationIds((prev) => {
      const next = new Set(prev);
      if (next.has(stationId)) {
        next.delete(stationId);
      } else {
        next.add(stationId);
      }
      return next;
    });
  };

  const handleToggleScopeTrack = (scopeName: string) => {
    if (localMode) {
      setLocalMode(false);
      setExpandAll(false);
      setEnabledScopes(new Set([scopeName]));
      pendingFitRef.current = true;
      return;
    }
    const currentEnabled = new Set(
      layout.scopeSummaries.filter((s) => s.isEnabled).map((s) => s.scope)
    );
    if (currentEnabled.has(scopeName)) {
      // Keep at least one scope track active
      if (currentEnabled.size > 1) {
        currentEnabled.delete(scopeName);
      }
    } else {
      currentEnabled.add(scopeName);
    }
    const allEnabled = layout.scopeSummaries.every((s) => currentEnabled.has(s.scope));
    setExpandAll(allEnabled);
    setEnabledScopes(currentEnabled);
    pendingFitRef.current = true;
  };

  const allScopesEnabled =
    !localMode &&
    layout.scopeSummaries.length > 0 &&
    layout.scopeSummaries.every((s) => s.isEnabled);

  return (
    <main className="bg-primary flex flex-col overflow-hidden min-w-0 h-full">
      {/* Minimal Map Toolbar with Local View + Explicit Scope Track Toggles */}
      <div className="px-3 py-1.5 border-b border-border bg-surface flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            aria-pressed={localMode}
            className={`editorial-toggle h-[26px] px-2 text-[11px] ${
              localMode ? 'is-active' : ''
            }`}
            onClick={() => {
              setLocalMode((prev) => !prev);
              pendingFitRef.current = true;
            }}
            title="Show only the selected guide's local neighborhood (prerequisites, parents, and sub-guides)"
          >
            Local
          </button>

          {layout.scopeSummaries.length > 1 && (
            <div
              className={`inline-flex items-center gap-1 flex-wrap border-l border-border pl-2 transition-opacity ${
                localMode ? 'opacity-55 hover:opacity-100' : ''
              }`}
              role="group"
              aria-label="Scope Track Visibility"
            >
              {layout.scopeSummaries.map((s) => {
                const isActive = !localMode && s.isEnabled;
                return (
                  <button
                    key={s.scope}
                    type="button"
                    aria-pressed={isActive}
                    className={`inline-flex items-center gap-1.5 h-[24px] px-1.5 rounded-none text-[10.5px] border-0 border-b-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-tint text-main border-b-accent font-medium'
                        : 'bg-transparent text-dim border-b-transparent hover:text-muted hover:border-b-border-focus'
                    }`}
                    onClick={() => handleToggleScopeTrack(s.scope)}
                    title={
                      localMode
                        ? `Exit Local view and show ${s.scope} track (${s.totalCount} guides)`
                        : `${s.isEnabled ? 'Hide' : 'Show'} ${s.scope} track (${s.totalCount} guides)`
                    }
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: isActive ? s.color : 'transparent',
                        border: `1px solid ${s.color}`,
                        opacity: isActive ? 1 : 0.45
                      }}
                    />
                    <span>{s.scope}</span>
                    <span className="font-mono text-[9.5px] opacity-70">{s.totalCount}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!localMode && layout.scopeSummaries.length > 2 && (
            <button
              type="button"
              className={`editorial-toggle h-[26px] px-2 text-[11px] ${
                allScopesEnabled ? 'is-active' : ''
              }`}
              onClick={() => {
                if (allScopesEnabled) {
                  const topTwo = new Set(
                    layout.scopeSummaries.slice(0, 2).map((s) => s.scope)
                  );
                  setExpandAll(false);
                  setEnabledScopes(topTwo);
                  setExpandedStationIds(new Set());
                } else {
                  setExpandAll(true);
                  setEnabledScopes(
                    new Set(layout.scopeSummaries.map((s) => s.scope))
                  );
                }
                pendingFitRef.current = true;
              }}
              title={
                allScopesEnabled
                  ? 'Collapse back to top 2 scope tracks'
                  : 'Show all scope tracks'
              }
            >
              {allScopesEnabled ? 'Top 2' : 'All'}
            </button>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm h-[26px]"
            onClick={() => fitToView(true)}
            title="Fit metro map to viewport (F)"
          >
            Fit
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm h-[26px]"
            onClick={() => studio.openNewGuideModal()}
            title="Create New Guide"
          >
            + New
          </button>
        </div>

        <div className="flex items-center gap-2 text-[10.5px] text-dim shrink-0">
          <span className="font-mono">
            {layout.visibleGuideCount}/{layout.totalGuideCount} guides
          </span>
          <span className="hidden md:inline text-border">•</span>
          <span className="hidden md:inline">Arrows walk • Right-click station for actions</span>
        </div>
      </div>

      {/* Interactive SVG Metro Canvas */}
      <div
        ref={containerRef}
        className={`flex-1 relative overflow-hidden min-h-0 qst-metro-map select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      >
        {guides.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-xs text-dim">
            <span>No guides in this knowledge graph.</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => studio.openNewGuideModal()}
            >
              + Create First Guide
            </button>
          </div>
        ) : (
          <svg className="w-full h-full block" role="img" aria-label="Knowledge Graph Metro Map">
            <defs>
              {/* Subtle dot grid pattern */}
              <pattern
                id="metro-dot-grid"
                width="24"
                height="24"
                patternUnits="userSpaceOnUse"
                patternTransform={`translate(${transform.x % 24}, ${transform.y % 24})`}
              >
                <circle cx="1" cy="1" r="1" fill={palette.dotGrid} />
              </pattern>

              {/* Soft glow filter for selected station & active transfers */}
              <filter id="metro-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="3.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            <rect width="100%" height="100%" fill="url(#metro-dot-grid)" />

            <g transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}>
              {/* Layer 1: Scope track backbones */}
              {layout.bands.map((band) => (
                <line
                  key={`band::${band.scope}`}
                  x1={band.railStartX}
                  y1={band.yCenter}
                  x2={band.railEndX}
                  y2={band.yCenter}
                  stroke={band.color}
                  strokeWidth={3}
                  strokeOpacity={0.16}
                  strokeLinecap="round"
                />
              ))}

              {/* Layer 2: Vertical N -> N-1 sub-guide transfer corridors */}
              {layout.transfers.map((t) => {
                const isLit = highlightedTransfers.has(t.id);
                return (
                  <g key={t.id}>
                    {/* Outer canvas casing for crisp overlaps */}
                    <path
                      d={t.path}
                      fill="none"
                      stroke={palette.canvasBg}
                      strokeWidth={isLit ? 7 : 5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      opacity={isLit ? 0.9 : 0.4}
                    />
                    {/* Subtle soft halo behind lit transfer (no SVG filter clipping) */}
                    {isLit && (
                      <path
                        d={t.path}
                        fill="none"
                        stroke={palette.activeHalo}
                        strokeWidth={palette.activeTransferHaloWidth}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        opacity={palette.activeHaloOpacity}
                      />
                    )}
                    {/* Transfer corridor stroke */}
                    <path
                      d={t.path}
                      fill="none"
                      stroke={isLit ? palette.activeTransferStroke : palette.inactiveTransferStroke}
                      strokeWidth={isLit ? palette.activeTransferWidth : 1.6}
                      strokeDasharray={isLit ? undefined : '5 4'}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      opacity={
                        isLit
                          ? 0.95
                          : hasActiveHighlight
                            ? palette.inactiveTransferDimOpacity
                            : palette.inactiveTransferOpacity
                      }
                    />
                  </g>
                );
              })}

              {/* Layer 3: Horizontal same-scope prerequisite rails */}
              {layout.rails.map((rail) => {
                const isLit = highlightedRails.has(rail.id);
                const opacity = isLit ? 1 : hasActiveHighlight ? 0.2 : 0.78;
                return (
                  <g key={rail.id} opacity={opacity}>
                    {/* Soft translucent outer halo for lit rails (avoids 0-height SVG filter clipping) */}
                    {isLit && (
                      <path
                        d={rail.path}
                        fill="none"
                        stroke={palette.activeHalo}
                        strokeWidth={rail.railWidth + palette.activeRailHaloPad}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        opacity={palette.activeHaloOpacity}
                      />
                    )}
                    <path
                      d={rail.path}
                      fill="none"
                      stroke={isLit ? palette.activeStroke : rail.color}
                      strokeWidth={
                        isLit ? rail.railWidth + palette.activeRailWidthBump : rail.railWidth
                      }
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {/* Subtle directional chevron at midpoint */}
                    <path
                      d={`M ${rail.chevronX - 3} ${rail.chevronY - 2.8} L ${rail.chevronX + 2} ${rail.chevronY} L ${rail.chevronX - 3} ${rail.chevronY + 2.8}`}
                      fill="none"
                      stroke={palette.canvasBg}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}

              {/* Layer 4: Circular transit stations with 2-line wrapped pill labels */}
              {layout.stations.map((st) => {
                const isSelected = st.id === selectedGuideId;
                const isHovered = st.id === hoveredId;
                const isLit = highlightedStations.has(st.id);
                const isDimmed = hasActiveHighlight && !isLit && !isSelected;
                const showBadge = !localMode && st.totalChildCount > 0 && layout.isLargeGraph;

                const lines = st.labelLines;
                const longestLineLen = Math.max(...lines.map((l) => l.length));
                const pillWidth = Math.max(54, Math.min(184, longestLineLen * 6.8 + 18));
                const lineHeight = 13.5;
                const pillHeight = lines.length * lineHeight + 10;
                const pillX = st.x - pillWidth / 2;
                const pillY = st.y - 16 - pillHeight;

                return (
                  <g
                    key={st.id}
                    data-metro-interactive="true"
                    className="cursor-pointer"
                    opacity={isDimmed ? 0.3 : 1}
                    onClick={() => handleStationClick(st)}
                    onDoubleClick={() => handleStationDoubleClick(st)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setEdgePopover(null);
                      const menuWidth = 170;
                      const menuHeight = 175;
                      const x = Math.min(e.clientX, Math.max(8, window.innerWidth - menuWidth - 8));
                      const y = Math.min(
                        e.clientY,
                        Math.max(8, window.innerHeight - menuHeight - 8)
                      );
                      setContextMenu({ guideId: st.id, x, y });
                    }}
                    onMouseEnter={() => setHoveredId(st.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === st.id ? null : prev))}
                  >
                    {/* Unified transparent hit-target spanning pill + gap + circle (+ badge) to prevent hover flicker */}
                    <rect
                      x={Math.min(pillX, st.x - 16)}
                      y={pillY - 2}
                      width={
                        Math.max(pillX + pillWidth, showBadge ? st.x + 52 : st.x + 16) -
                        Math.min(pillX, st.x - 16)
                      }
                      height={st.y + 14 - (pillY - 2)}
                      fill="transparent"
                    />

                    {/* Selection glow halo */}
                    {isSelected && (
                      <circle
                        cx={st.x}
                        cy={st.y}
                        r={14.5}
                        fill="none"
                        stroke={palette.activeStroke}
                        strokeWidth={1.8}
                        strokeOpacity={theme === 'light' ? 0.35 : 0.8}
                        filter={theme === 'light' ? undefined : 'url(#metro-glow)'}
                      />
                    )}

                    {/* Station outer ring */}
                    <circle
                      cx={st.x}
                      cy={st.y}
                      r={isSelected || isHovered ? 9.5 : 8}
                      fill={palette.canvasBg}
                      stroke={isSelected || isHovered ? palette.activeStroke : st.color}
                      strokeWidth={isSelected ? 3.2 : 2.8}
                    />

                    {/* Interchange inner dot for stations with sub-guides */}
                    {st.totalChildCount > 0 && (
                      <circle
                        cx={st.x}
                        cy={st.y}
                        r={2.8}
                        fill={isSelected || isHovered ? palette.activeStroke : st.color}
                      />
                    )}

                    {/* Compact 2-line wrapped label pill */}
                    <g>
                      <rect
                        x={pillX}
                        y={pillY}
                        width={pillWidth}
                        height={pillHeight}
                        rx={5}
                        fill={isSelected ? palette.pillSelectedFill : palette.pillFill}
                        fillOpacity={0.96}
                        stroke={
                          isSelected
                            ? palette.pillSelectedStroke
                            : isHovered
                              ? palette.pillHoverStroke
                              : palette.pillStroke
                        }
                        strokeWidth={isSelected ? 1.2 : 1}
                      />
                      {lines.map((line, idx) => (
                        <text
                          key={idx}
                          x={st.x}
                          y={pillY + 14.5 + idx * lineHeight}
                          textAnchor="middle"
                          fill={isSelected || isHovered ? palette.pillActiveText : palette.pillText}
                          fontSize={11}
                          fontWeight={isSelected ? 600 : 500}
                        >
                          {line}
                        </text>
                      ))}
                    </g>

                    {/* Expand/collapse +N pill for large graphs */}
                    {showBadge && (
                      <g
                        transform={`translate(${st.x + 15}, ${st.y - 9})`}
                        onClick={(e) => handleToggleStationExpand(e, st.id)}
                      >
                        <rect
                          x={0}
                          y={0}
                          width={34}
                          height={18}
                          rx={9}
                          fill={
                            st.hiddenChildCount > 0
                              ? palette.badgeFillCollapsed
                              : palette.badgeFillExpanded
                          }
                          stroke={
                            st.hiddenChildCount > 0
                              ? palette.badgeStrokeCollapsed
                              : palette.badgeStrokeExpanded
                          }
                          strokeWidth={1}
                        />
                        <text
                          x={17}
                          y={12.5}
                          textAnchor="middle"
                          fill={
                            st.hiddenChildCount > 0
                              ? palette.badgeTextCollapsed
                              : palette.badgeTextExpanded
                          }
                          fontSize={9.5}
                          fontWeight={600}
                          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                        >
                          {st.hiddenChildCount > 0
                            ? `+${st.hiddenChildCount}`
                            : `▾${st.totalChildCount}`}
                        </text>
                      </g>
                    )}

                    <title>
                      {`${st.id} (${st.scope}) • ${st.lineCount} lines` +
                        (st.prereqCount > 0 ? ` • ${st.prereqCount} prereq(s)` : '') +
                        (st.totalChildCount > 0 ? ` • ${st.totalChildCount} sub-guide(s)` : '')}
                    </title>
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* Sticky Left Scope Line Pills (stay pinned horizontally, aligned to each band's Y) */}
        {layout.bands.length > 0 && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[160px] overflow-hidden">
            {layout.bands.map((band) => {
              const screenY = band.yCenter * transform.scale + transform.y;
              return (
                <button
                  key={`sticky::${band.scope}`}
                  type="button"
                  data-metro-interactive="true"
                  className="pointer-events-auto absolute left-3 inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full bg-surface/90 backdrop-blur-sm border text-[10px] font-bold tracking-[0.05em] font-mono cursor-pointer transition-colors hover:bg-card-hover shadow-[var(--shadow-pill)] max-w-[144px]"
                  style={{
                    top: `${screenY - 12}px`,
                    borderColor: band.color,
                    color: band.textColor
                  }}
                  onClick={() => fitBandToView(band)}
                  title={`Fit ${band.scope} track in view`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: band.color }}
                  />
                  <span className="truncate">{band.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom-left Zoom HUD */}
        <div
          data-metro-interactive="true"
          className="absolute bottom-3 left-3 inline-flex items-center bg-surface/95 border border-border rounded-[5px] p-0.5 gap-0.5 shadow-[var(--shadow-float)]"
        >
          <button
            type="button"
            className="h-6 w-6 flex items-center justify-center rounded bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-xs font-semibold"
            onClick={() => zoomBy(1.2)}
            title="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className="h-6 w-6 flex items-center justify-center rounded bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-xs font-semibold"
            onClick={() => zoomBy(1 / 1.2)}
            title="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            className="h-6 px-1.5 rounded bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-[10px] font-mono"
            onClick={() => setTransform((prev) => ({ ...prev, scale: 1 }))}
            title="Reset zoom to 100%"
          >
            {Math.round(transform.scale * 100)}%
          </button>
          <div className="w-px h-3.5 bg-border mx-0.5" />
          <button
            type="button"
            className="h-6 px-1.5 rounded bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-[10px] font-medium"
            onClick={() => fitToView(true)}
            title="Fit map to screen (F)"
          >
            Fit
          </button>
        </div>

        {/* Bottom-right Compact Legend */}
        <div
          data-metro-interactive="true"
          className="hidden sm:flex flex-col gap-1 absolute bottom-3 right-3 bg-surface/92 border border-border rounded-[5px] px-2.5 py-2 text-[10px] text-muted shadow-[var(--shadow-float)] pointer-events-none"
        >
          <div className="flex items-center gap-2">
            <span className="inline-block w-4 h-[3px] rounded-full bg-silver" />
            <span>Prerequisites (same scope)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block w-4 border-t border-dashed border-dim" />
            <span>Sub-guides (N → N-1)</span>
          </div>
        </div>

        {/* Station Right-Click Context Menu */}
        {contextMenu && (
          <div
            ref={contextMenuRef}
            data-metro-interactive="true"
            className="fixed w-44 bg-surface border border-border rounded-[5px] p-1 shadow-[var(--shadow-popover)] z-[9970] flex flex-col gap-0.5"
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="px-2.5 py-1 text-[10px] font-mono text-dim truncate border-b border-border mb-0.5">
              {contextMenu.guideId}
            </div>
            <button
              type="button"
              className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
              onClick={() => {
                const target = contextMenu.guideId;
                setContextMenu(null);
                void studio.selectGuide(target).then(() => {
                  if (studio.selectedGuideId === target) {
                    studio.startEditingGuide();
                  }
                });
              }}
            >
              Edit Guide
            </button>
            <button
              type="button"
              className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
              onClick={() => {
                const { guideId, x, y } = contextMenu;
                setContextMenu(null);
                setEdgePopover({ guideId, x, y });
              }}
            >
              Edit Links…
            </button>
            <button
              type="button"
              className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
              onClick={() => {
                const target = contextMenu.guideId;
                setContextMenu(null);
                studio.openRenameGuideModal(target);
              }}
            >
              Rename…
            </button>
            <button
              type="button"
              className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
              onClick={() => {
                const target = contextMenu.guideId;
                setContextMenu(null);
                studio.openMoveGuideModal(target);
              }}
            >
              Move to Folder…
            </button>
            <div className="h-px bg-border my-0.5" />
            <button
              type="button"
              className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-danger hover:bg-card-hover"
              onClick={() => {
                const target = contextMenu.guideId;
                setContextMenu(null);
                studio.openDeleteGuideModal(target);
              }}
            >
              Delete…
            </button>
          </div>
        )}

        {/* Quick Link / Unlink Popover */}
        {edgePopover && (
          <MetroEdgePopover
            guideId={edgePopover.guideId}
            x={edgePopover.x}
            y={edgePopover.y}
            onClose={() => setEdgePopover(null)}
          />
        )}
      </div>
    </main>
  );
});

export default MetroMapView;
