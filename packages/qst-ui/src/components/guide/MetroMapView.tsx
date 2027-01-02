import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { useQstStore } from "../../backend";
import {
  buildBlueprintLayout,
  collectAncestorIds,
  findNextBlueprintGuide,
  LARGE_GRAPH_THRESHOLD,
  type BlueprintEdge,
  type BlueprintGuideInput,
  type BlueprintNode,
  type BlueprintWalkDirection,
} from "../../stores/blueprintLayout";
import {
  clamp,
  computeWheelZoomFactor,
  MAP_MAX_ZOOM,
  MAP_MIN_ZOOM,
  openingTransform,
  stepSmoothZoom,
  zoomTransformAroundPoint,
  type ViewportTransform,
} from "../../stores/mapZoom";

const MIN_ZOOM = MAP_MIN_ZOOM;
const MAX_ZOOM = MAP_MAX_ZOOM;
const FRAME_HEADER_HEIGHT = 38;
const TOGGLE_ZONE_WIDTH = 44;
const MONO_FONT =
  "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)";
const TOGGLE_TRANSITION = "fill 120ms ease, stroke 120ms ease";

export interface MetroMapViewProps {
  toolbarActions?: ReactNode;
  hintText?: string;
  onStationContextMenu?: (
    stationId: string,
    e: ReactMouseEvent<SVGGElement>,
  ) => void;
  overlaySlot?: ReactNode;
  emptySlot?: ReactNode;
  keyboardBlocked?: boolean;
}

const MetroMapView = observer(function MetroMapView({
  toolbarActions,
  hintText = "Click to select • Double-click / Enter to read",
  onStationContextMenu,
  overlaySlot,
  emptySlot,
  keyboardBlocked = false,
}: MetroMapViewProps) {
  const studio = useQstStore();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const graph = studio.graph;
  const guides: BlueprintGuideInput[] = useMemo(
    () =>
      (graph?.guides || []).map((g) => ({
        id: g.id,
        scope: g.scope || "",
        line_count: g.line_count || 0,
        prerequisites: g.prerequisites || [],
        sub_guides: g.sub_guides || [],
      })),
    [graph],
  );

  const scopes = useMemo(() => graph?.scopes || [], [graph]);
  const selectedGuideId = studio.selectedGuideId || null;
  const graphKey = `${studio.storageNamespace}::${guides.length}`;
  const hasPersistedState = studio.layout.metroMapGraphKey === graphKey;
  const defaultExpandAll = guides.length <= LARGE_GRAPH_THRESHOLD;

  const [transform, setTransformState] = useState<ViewportTransform>(
    () =>
      (hasPersistedState && studio.layout.metroMapTransform) || {
        x: 24,
        y: 24,
        scale: 1,
      },
  );
  const [isPanning, setIsPanning] = useState(false);
  const [expandedIds, setExpandedIdsState] = useState<Set<string>>(() => {
    if (hasPersistedState) {
      return new Set(studio.layout.metroMapExpandedStationIds);
    }
    return defaultExpandAll
      ? new Set()
      : collectAncestorIds(guides, selectedGuideId);
  });
  const [expandAll, setExpandAllState] = useState<boolean>(() =>
    hasPersistedState ? studio.layout.metroMapExpandAll : defaultExpandAll,
  );
  const [hoveredGuideId, setHoveredGuideId] = useState<string | null>(null);
  const [hoveredToggleKey, setHoveredToggleKey] = useState<string | null>(null);

  const setTransform = useCallback(
    (
      next:
        ViewportTransform | ((prev: ViewportTransform) => ViewportTransform),
    ) => {
      setTransformState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        transformRef.current = resolved;
        studio.layout.metroMapTransform = resolved;
        return resolved;
      });
    },
    [],
  );

  const setExpandedIds = useCallback(
    (next: Set<string> | ((prev: Set<string>) => Set<string>)) => {
      setExpandedIdsState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        studio.layout.metroMapExpandedStationIds = Array.from(resolved);
        return resolved;
      });
    },
    [],
  );

  const setExpandAll = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setExpandAllState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        studio.layout.metroMapExpandAll = resolved;
        return resolved;
      });
    },
    [],
  );

  const pendingFitRef = useRef<boolean>(
    !hasPersistedState || !studio.layout.metroMapTransform,
  );
  const transformRef = useRef<ViewportTransform>(transform);
  transformRef.current = transform;
  const animFrameRef = useRef<number | null>(null);
  const wheelZoomRef = useRef<{
    active: boolean;
    targetScale: number;
    cursorX: number;
    cursorY: number;
    lastFrameTime: number;
  }>({
    active: false,
    targetScale: 1,
    cursorX: 0,
    cursorY: 0,
    lastFrameTime: 0,
  });
  const skipNextAutoPanIdRef = useRef<string | null>(null);
  const prevSelectedIdRef = useRef<string | null>(
    hasPersistedState
      ? studio.layout.metroMapLastSelectedGuideId
      : selectedGuideId,
  );

  const cancelAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    wheelZoomRef.current.active = false;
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
        const eased = 1 - Math.pow(1 - raw, 3);
        setTransform({
          x: start.x + (target.x - start.x) * eased,
          y: start.y + (target.y - start.y) * eased,
          scale: start.scale + (target.scale - start.scale) * eased,
        });
        if (raw < 1) {
          animFrameRef.current = requestAnimationFrame(step);
        } else {
          animFrameRef.current = null;
        }
      };
      animFrameRef.current = requestAnimationFrame(step);
    },
    [cancelAnimation, setTransform],
  );

  // Reset map state only when switching to a different workspace/graph
  useEffect(() => {
    if (studio.layout.metroMapGraphKey === graphKey) return;
    studio.layout.resetMetroMapState(graphKey);
    const shouldExpandAll = guides.length <= LARGE_GRAPH_THRESHOLD;
    const initialExpanded = shouldExpandAll
      ? new Set<string>()
      : collectAncestorIds(guides, selectedGuideId);
    setExpandAll(shouldExpandAll);
    setExpandedIds(initialExpanded);
    setHoveredGuideId(null);
    setHoveredToggleKey(null);
    pendingFitRef.current = true;
  }, [graphKey, guides, selectedGuideId, setExpandAll, setExpandedIds]);

  const theme = studio.layout.theme;
  const isLight = theme === "light";
  const palette = {
    dotGrid: "var(--color-border)",
    activeStroke: "var(--color-accent)",
    activeHover: "var(--color-accent-hover)",
    activeSurface: "var(--color-accent-surface)",
    activeInk: "var(--color-accent-ink)",
    frameBorder: "var(--color-border)",
    frameBorderHover: "var(--color-border-focus)",
    headerDivider: "var(--color-border-subtle)",
    edgeInactive: "var(--blueprint-edge-inactive)",
    scopeText: "var(--color-dim)",
    labelText: isLight ? "var(--color-body)" : "var(--color-silver)",
    labelHover: "var(--color-main)",
    labelSelected: isLight ? "var(--color-accent-ink)" : "var(--color-main)",
    toggleText: "var(--color-muted)",
    toggleCountText: isLight ? "var(--color-body)" : "var(--color-silver)",
    toggleDivider: "var(--color-border-subtle)",
    toggleDividerHover: "var(--color-border-focus)",
    reuseText: "var(--color-silver)",
  };

  const layout = useMemo(
    () =>
      buildBlueprintLayout({
        guides,
        scopes,
        expandedIds,
        expandAll,
        selectedGuideId,
      }),
    [guides, scopes, expandedIds, expandAll, selectedGuideId],
  );

  const fitToView = useCallback(
    (animate = false) => {
      const el = containerRef.current;
      if (!el || layout.nodes.length === 0) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const pad = 32;
      const availW = Math.max(120, rect.width - pad * 2);
      const availH = Math.max(120, rect.height - pad * 2);
      const scale = clamp(
        Math.min(
          availW / layout.bounds.width,
          availH / layout.bounds.height,
          1.1,
        ),
        MIN_ZOOM,
        MAX_ZOOM,
      );
      const x = (rect.width - layout.bounds.width * scale) / 2;
      const y = (rect.height - layout.bounds.height * scale) / 2;
      animateToTransform({ x, y, scale }, animate ? 220 : 0);
    },
    [
      layout.bounds.width,
      layout.bounds.height,
      layout.nodes.length,
      animateToTransform,
    ],
  );

  /** Shows the whole map, or on a small screen as much of it as stays readable. */
  const openView = useCallback(() => {
    const el = containerRef.current;
    if (!el || !studio.layout.isCompactViewport) {
      fitToView(false);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || layout.nodes.length === 0) return;
    // A guide inside a collapsed topic has no tile, so show the topic instead.
    const topics = collectAncestorIds(guides, selectedGuideId);
    const node =
      layout.nodes.find((n) => n.guideId === selectedGuideId) ??
      layout.nodes
        .filter((n) => topics.has(n.guideId))
        .sort((a, b) => b.depth - a.depth)[0] ??
      layout.nodes[0];
    animateToTransform(
      openingTransform(rect, layout.bounds, {
        x: node.x + node.width / 2,
        y: node.y + Math.min(node.height / 2, 120),
      }),
      0,
    );
  }, [
    fitToView,
    layout.nodes,
    layout.bounds,
    guides,
    selectedGuideId,
    animateToTransform,
    studio.layout,
  ]);

  const centerOnGuide = useCallback(
    (guideId: string, animate = true) => {
      const el = containerRef.current;
      const node = layout.nodes.find((n) => n.guideId === guideId);
      if (!el || !node) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const scale = transformRef.current.scale;
      const cx = node.x + node.width / 2;
      const cy = node.y + Math.min(node.height / 2, 120);
      const targetX = rect.width * 0.5 - cx * scale;
      const targetY = rect.height * 0.5 - cy * scale;
      animateToTransform({ x: targetX, y: targetY, scale }, animate ? 200 : 0);
    },
    [layout.nodes, animateToTransform],
  );

  // Refit cleanly after layout updates when requested (initial load, Expand/Collapse All)
  useEffect(() => {
    if (pendingFitRef.current && layout.nodes.length > 0) {
      // Stays pending until it runs, since a layout change cancels this frame and asks again.
      const frame = requestAnimationFrame(() => {
        pendingFitRef.current = false;
        openView();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [
    layout.bounds.width,
    layout.bounds.height,
    layout.nodes.length,
    openView,
  ]);

  // Auto-expand ancestry and pan when selection changes externally (sidebar / Ctrl+P / keyboard)
  useEffect(() => {
    const prev = prevSelectedIdRef.current;
    prevSelectedIdRef.current = selectedGuideId;
    studio.layout.metroMapLastSelectedGuideId = selectedGuideId;
    if (!selectedGuideId || selectedGuideId === prev) return;

    if (!expandAll) {
      const ancestors = collectAncestorIds(guides, selectedGuideId);
      if (ancestors.size > 0) {
        setExpandedIds((curr) => {
          let changed = false;
          const next = new Set(curr);
          for (const a of ancestors) {
            if (!next.has(a)) {
              next.add(a);
              changed = true;
            }
          }
          return changed ? next : curr;
        });
      }
    }

    if (skipNextAutoPanIdRef.current === selectedGuideId) {
      skipNextAutoPanIdRef.current = null;
      return;
    }

    if (!pendingFitRef.current) {
      const frame = requestAnimationFrame(() =>
        centerOnGuide(selectedGuideId, true),
      );
      return () => cancelAnimationFrame(frame);
    }
  }, [selectedGuideId, expandAll, guides, setExpandedIds, centerOnGuide]);

  const toggleExpandGuide = useCallback(
    (guideId: string) => {
      setHoveredToggleKey(null);
      setHoveredGuideId(null);
      if (expandAll) {
        // Switching from Expand All: materialize all expandable IDs except the toggled one
        const allExpandable = new Set(
          guides
            .filter((g) => (g.sub_guides || []).length > 0)
            .map((g) => g.id),
        );
        allExpandable.delete(guideId);
        setExpandAll(false);
        setExpandedIds(allExpandable);
        return;
      }

      setExpandedIds((prev) => {
        const next = new Set(prev);
        if (next.has(guideId)) {
          next.delete(guideId);
        } else {
          next.add(guideId);
        }
        return next;
      });
    },
    [expandAll, guides, setExpandAll, setExpandedIds],
  );

  // Keyboard walking (arrows), Enter to read, E/Space to expand/collapse, F to Fit
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        studio.showCommandPalette ||
        keyboardBlocked ||
        studio.workspaceMode !== "graph" ||
        studio.layout.graphCenterView !== "map"
      ) {
        return;
      }
      if (
        studio.layout.rightPaneOpen &&
        studio.layout.activeRightTab === "practice" &&
        studio.practice.practiceSession.stage === "running"
      ) {
        return;
      }

      const active = document.activeElement;
      if (active) {
        const tag = active.tagName.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          tag === "math-field" ||
          (active as HTMLElement).isContentEditable
        ) {
          return;
        }
      }

      let dir: BlueprintWalkDirection | null = null;
      if (e.key === "ArrowLeft") dir = "left";
      else if (e.key === "ArrowRight") dir = "right";
      else if (e.key === "ArrowUp") dir = "up";
      else if (e.key === "ArrowDown") dir = "down";

      if (dir) {
        const nextId = findNextBlueprintGuide(layout, selectedGuideId, dir);
        if (nextId && nextId !== selectedGuideId) {
          e.preventDefault();
          void studio.selectGuide(nextId);
        }
        return;
      }

      if (e.key === "Enter" && selectedGuideId) {
        e.preventDefault();
        studio.layout.setGraphCenterView("reader");
        return;
      }

      if (
        (e.key === "e" || e.key === "E" || e.key === " ") &&
        selectedGuideId
      ) {
        const node = layout.nodes.find((n) => n.guideId === selectedGuideId);
        if (node && node.childCount > 0) {
          e.preventDefault();
          toggleExpandGuide(selectedGuideId);
        }
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        fitToView(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [layout, selectedGuideId, fitToView, keyboardBlocked, toggleExpandGuide]);

  // Hover-only 1-hop prerequisite + shared-copy highlighting
  const { highlightedGuideIds, highlightedEdgeIds, activeAncestorKeys } =
    useMemo(() => {
      const hGuides = new Set<string>();
      const hEdges = new Set<string>();
      const ancKeys = new Set<string>();

      if (!hoveredGuideId) {
        return {
          highlightedGuideIds: hGuides,
          highlightedEdgeIds: hEdges,
          activeAncestorKeys: ancKeys,
        };
      }

      hGuides.add(hoveredGuideId);

      for (const edge of layout.edges) {
        if (
          edge.sourceGuideId === hoveredGuideId ||
          edge.targetGuideId === hoveredGuideId
        ) {
          hEdges.add(edge.id);
          hGuides.add(edge.sourceGuideId);
          hGuides.add(edge.targetGuideId);
        }
      }

      // Keep ancestor frames of highlighted nodes un-dimmed so nested highlights stay crisp
      const byKey = new Map(layout.nodes.map((n) => [n.instanceKey, n]));
      for (const node of layout.nodes) {
        if (!hGuides.has(node.guideId)) continue;
        let pKey = node.parentInstanceKey;
        while (pKey) {
          if (ancKeys.has(pKey)) break;
          ancKeys.add(pKey);
          pKey = byKey.get(pKey)?.parentInstanceKey ?? null;
        }
      }

      return {
        highlightedGuideIds: hGuides,
        highlightedEdgeIds: hEdges,
        activeAncestorKeys: ancKeys,
      };
    }, [hoveredGuideId, layout.nodes, layout.edges]);

  const hasActiveHighlight =
    Boolean(hoveredGuideId) && highlightedGuideIds.size > 0;

  // Group nodes and edges by depth for clean back-to-front SVG layering
  const layersByDepth = useMemo(() => {
    const layers: Array<{
      depth: number;
      nodes: BlueprintNode[];
      edges: BlueprintEdge[];
    }> = [];
    for (let d = 0; d <= layout.maxDepth; d++) {
      layers.push({ depth: d, nodes: [], edges: [] });
    }
    for (const n of layout.nodes) {
      layers[n.depth]?.nodes.push(n);
    }
    for (const e of layout.edges) {
      layers[e.depth]?.edges.push(e);
    }
    return layers;
  }, [layout.nodes, layout.edges, layout.maxDepth]);

  // Pointer pan handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as Element).closest('[data-blueprint-interactive="true"]'))
      return;
    cancelAnimation();
    setHoveredToggleKey(null);
    setHoveredGuideId(null);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: transformRef.current.x,
      origY: transformRef.current.y,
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
      y: dragRef.current.origY + dy,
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

  // Smooth cursor-centered wheel zoom (non-passive listener so preventDefault reliably blocks page scroll/pinch)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const tickWheelZoom = (now: number) => {
      const wz = wheelZoomRef.current;
      if (!wz.active) {
        animFrameRef.current = null;
        return;
      }

      const dt = now - wz.lastFrameTime;
      wz.lastFrameTime = now;

      const { transform: nextTransform, done } = stepSmoothZoom(
        transformRef.current,
        wz.targetScale,
        wz.cursorX,
        wz.cursorY,
        dt,
      );
      transformRef.current = nextTransform;
      setTransform(nextTransform);

      if (done) {
        wz.active = false;
        animFrameRef.current = null;
      } else {
        animFrameRef.current = requestAnimationFrame(tickWheelZoom);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      const factor = computeWheelZoomFactor(
        e.deltaY,
        e.deltaMode,
        e.ctrlKey,
        rect.height,
      );
      if (factor === 1) return;

      const wz = wheelZoomRef.current;
      const baseScale = wz.active ? wz.targetScale : transformRef.current.scale;
      const nextTargetScale = clamp(baseScale * factor, MIN_ZOOM, MAX_ZOOM);

      // Cancel any non-wheel transform animation (e.g. Fit / centerOnGuide)
      if (!wz.active && animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }

      const prefersReducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

      if (prefersReducedMotion) {
        wz.active = false;
        const snapped = zoomTransformAroundPoint(
          transformRef.current,
          nextTargetScale,
          cursorX,
          cursorY,
        );
        transformRef.current = snapped;
        setTransform(snapped);
        return;
      }

      wz.targetScale = nextTargetScale;
      wz.cursorX = cursorX;
      wz.cursorY = cursorY;

      if (!wz.active) {
        wz.active = true;
        wz.lastFrameTime = performance.now();
        animFrameRef.current = requestAnimationFrame(tickWheelZoom);
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, [setTransform]);

  const zoomBy = (factor: number) => {
    cancelAnimation();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((prev) =>
      zoomTransformAroundPoint(prev, prev.scale * factor, cx, cy),
    );
  };

  const handleNodeClick = (
    e: ReactMouseEvent<SVGGElement>,
    node: BlueprintNode,
  ) => {
    e.stopPropagation();
    skipNextAutoPanIdRef.current = node.guideId;
    void studio.selectGuide(node.guideId);
  };

  const handleNodeDoubleClick = (
    e: ReactMouseEvent<SVGGElement>,
    node: BlueprintNode,
  ) => {
    e.stopPropagation();
    void studio.selectGuide(node.guideId);
    studio.layout.setGraphCenterView("reader");
  };

  const handleToggleButtonClick = (
    e: ReactMouseEvent<SVGGElement>,
    guideId: string,
  ) => {
    e.stopPropagation();
    toggleExpandGuide(guideId);
  };

  const handleExpandAll = () => {
    setHoveredToggleKey(null);
    setHoveredGuideId(null);
    setExpandAll(true);
    setExpandedIds(new Set());
    pendingFitRef.current = true;
  };

  const handleCollapseAll = () => {
    setHoveredToggleKey(null);
    setHoveredGuideId(null);
    setExpandAll(false);
    setExpandedIds(new Set());
    pendingFitRef.current = true;
  };

  const isFullyCollapsed = !expandAll && expandedIds.size === 0;
  const effectiveHintText =
    layout.expandableGuideCount > 0 && !/\bexpand\b/i.test(hintText)
      ? `${hintText} • Click ›N / E to expand`
      : hintText;

  return (
    <main className="bg-primary flex flex-col overflow-hidden min-w-0 h-full">
      {/* Blueprint Map Toolbar */}
      <div className="px-3 py-1.5 border-b border-border bg-surface flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          {layout.expandableGuideCount > 0 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-pressed={expandAll}
                aria-label="Expand all nested sub-guide frames"
                className={`editorial-toggle h-[26px] w-[26px] p-0 inline-flex items-center justify-center ${
                  expandAll ? "is-active" : ""
                }`}
                onClick={handleExpandAll}
                title="Expand all nested sub-guide frames"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m7 15 5 5 5-5" />
                  <path d="m7 9 5-5 5 5" />
                </svg>
              </button>
              <button
                type="button"
                aria-pressed={isFullyCollapsed}
                aria-label="Collapse back to top-level frames"
                className={`editorial-toggle h-[26px] w-[26px] p-0 inline-flex items-center justify-center ${
                  isFullyCollapsed ? "is-active" : ""
                }`}
                onClick={handleCollapseAll}
                title="Collapse back to top-level frames"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m7 20 5-5 5 5" />
                  <path d="m7 4 5 5 5-5" />
                </svg>
              </button>
            </div>
          )}

          {toolbarActions}
        </div>

        <div className="flex items-center gap-2 text-[10.5px] text-dim shrink-0">
          <span className="font-mono">
            {layout.visibleGuideCount}/{layout.totalGuideCount} guides
          </span>
          <span className="hidden md:inline text-border">•</span>
          <span className="hidden md:inline">{effectiveHintText}</span>
        </div>
      </div>

      {/* Interactive SVG Nested Blueprint Canvas */}
      <div
        ref={containerRef}
        className={`flex-1 relative overflow-hidden min-h-0 qst-metro-map select-none touch-none ${
          isPanning ? "cursor-grabbing" : "cursor-grab"
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {guides.length === 0 ? (
          (emptySlot ?? (
            <div className="h-full flex items-center justify-center text-xs text-dim">
              No guides in this knowledge graph.
            </div>
          ))
        ) : (
          <svg
            className="w-full h-full block"
            role="img"
            aria-label="Knowledge Graph Nested Blueprint"
            onMouseLeave={() => {
              setHoveredGuideId(null);
              setHoveredToggleKey(null);
            }}
          >
            <defs>
              <pattern
                id="blueprint-dot-grid"
                width="24"
                height="24"
                patternUnits="userSpaceOnUse"
                patternTransform={`translate(${transform.x % 24}, ${transform.y % 24})`}
              >
                <circle
                  cx="1"
                  cy="1"
                  r="1"
                  fill={palette.dotGrid}
                  fillOpacity={isLight ? 0.65 : 0.5}
                />
              </pattern>

              <marker
                id="bp-arrow"
                viewBox="0 0 6 6"
                refX="5"
                refY="3"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path
                  d="M 0 0.75 L 5.5 3 L 0 5.25 z"
                  fill={palette.edgeInactive}
                />
              </marker>

              <marker
                id="bp-arrow-active"
                viewBox="0 0 6 6"
                refX="5"
                refY="3"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path
                  d="M 0 0.75 L 5.5 3 L 0 5.25 z"
                  fill={palette.activeStroke}
                />
              </marker>
            </defs>

            <rect width="100%" height="100%" fill="url(#blueprint-dot-grid)" />

            <g
              transform={`translate(${transform.x}, ${transform.y}) scale(${transform.scale})`}
            >
              {layersByDepth.map((layer) => (
                <g key={`depth-${layer.depth}`}>
                  {/* Frames at this nesting depth */}
                  {layer.nodes.map((node) => {
                    const isSelected = node.guideId === selectedGuideId;
                    const isHovered = node.guideId === hoveredGuideId;
                    const isLit = highlightedGuideIds.has(node.guideId);
                    const isAncestor = activeAncestorKeys.has(node.instanceKey);
                    const isDimmed =
                      hasActiveHighlight &&
                      !isLit &&
                      !isAncestor &&
                      !isSelected;
                    const depthFill = `var(--blueprint-depth-${Math.min(node.depth, 3)})`;
                    const isShared = node.parentCount > 1;
                    const hasChildren = node.childCount > 0;
                    const isToggleHovered =
                      hoveredToggleKey === node.instanceKey;
                    const toggleWidth = TOGGLE_ZONE_WIDTH;
                    const toggleX = node.x + node.width - toggleWidth;
                    const toggleZoneHeight = node.isExpanded
                      ? FRAME_HEADER_HEIGHT
                      : node.height;
                    const toggleMidY = toggleZoneHeight / 2;
                    const countChars = String(node.childCount).length;
                    const chevronX = countChars > 1 ? 7 : 10;
                    const countX = countChars > 1 ? 20 : 23;
                    const toggleDividerStroke = isToggleHovered
                      ? palette.activeStroke
                      : isHovered
                        ? palette.toggleDividerHover
                        : palette.toggleDivider;
                    const toggleChevronStroke = isToggleHovered
                      ? palette.activeHover
                      : node.isExpanded
                        ? isHovered
                          ? palette.activeStroke
                          : palette.toggleText
                        : isHovered
                          ? palette.activeHover
                          : palette.activeStroke;
                    const toggleCountFill = isToggleHovered
                      ? palette.activeInk
                      : isHovered
                        ? palette.labelHover
                        : node.isExpanded
                          ? palette.toggleText
                          : palette.toggleCountText;
                    const toggleTooltip = node.isExpanded
                      ? `Collapse ${node.childCount} sub-guide${node.childCount === 1 ? "" : "s"}`
                      : `Expand ${node.childCount} sub-guide${node.childCount === 1 ? "" : "s"}`;

                    return (
                      <g
                        key={node.instanceKey}
                        data-blueprint-interactive="true"
                        className="cursor-pointer"
                        opacity={isDimmed ? 0.45 : 1}
                        onClick={(e) => handleNodeClick(e, node)}
                        onDoubleClick={(e) => handleNodeDoubleClick(e, node)}
                        onContextMenu={
                          onStationContextMenu
                            ? (e) => onStationContextMenu(node.guideId, e)
                            : undefined
                        }
                        onMouseEnter={() => setHoveredGuideId(node.guideId)}
                        onMouseLeave={() => {
                          setHoveredGuideId((prev) =>
                            prev === node.guideId ? null : prev,
                          );
                          setHoveredToggleKey((prev) =>
                            prev === node.instanceKey ? null : prev,
                          );
                        }}
                      >
                        {/* Outer architectural frame */}
                        <rect
                          x={node.x}
                          y={node.y}
                          width={node.width}
                          height={node.height}
                          rx={2}
                          fill={depthFill}
                          stroke={
                            isSelected || isHovered || isLit
                              ? palette.activeStroke
                              : palette.frameBorder
                          }
                          strokeWidth={
                            isSelected ? 1.6 : isHovered || isLit ? 1.35 : 1
                          }
                        />

                        {/* Left accent bar on selected frame for unmistakable "you are here" pin */}
                        {isSelected && (
                          <rect
                            x={node.x}
                            y={node.y}
                            width={3}
                            height={
                              node.isExpanded
                                ? FRAME_HEADER_HEIGHT
                                : node.height
                            }
                            fill={palette.activeStroke}
                          />
                        )}

                        {node.isExpanded ? (
                          <>
                            {/* Expanded frame header divider */}
                            <line
                              x1={node.x}
                              y1={node.y + FRAME_HEADER_HEIGHT}
                              x2={node.x + node.width}
                              y2={node.y + FRAME_HEADER_HEIGHT}
                              stroke={palette.headerDivider}
                              strokeWidth={1}
                            />

                            {/* Scope tag */}
                            <text
                              x={node.x + 12}
                              y={node.y + 13}
                              fill={palette.scopeText}
                              fontSize={8.5}
                              fontWeight={600}
                              letterSpacing="0.08em"
                              style={{
                                fontFamily:
                                  "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
                              }}
                            >
                              {node.scopeLabel}
                            </text>

                            {/* Guide title in header */}
                            <text
                              x={node.x + 12}
                              y={node.y + 29}
                              fill={
                                isSelected
                                  ? palette.labelSelected
                                  : isHovered
                                    ? palette.labelHover
                                    : palette.labelText
                              }
                              fontSize={node.depth === 0 ? 12.5 : 11.5}
                              fontWeight={isSelected ? 600 : 500}
                              style={{ fontFamily: MONO_FONT }}
                            >
                              {node.guideId}
                            </text>

                            {/* Shared reuse indicator (×N) */}
                            {isShared && (
                              <text
                                x={toggleX - 8}
                                y={node.y + 23}
                                textAnchor="end"
                                fill={
                                  isHovered || isLit
                                    ? palette.activeStroke
                                    : palette.reuseText
                                }
                                fontSize={9.5}
                                fontWeight={600}
                                style={{
                                  fontFamily:
                                    "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
                                }}
                              >
                                {`×${node.parentCount}`}
                              </text>
                            )}

                            {/* Collapse action zone */}
                            <g
                              transform={`translate(${toggleX}, ${node.y})`}
                              onClick={(e) =>
                                handleToggleButtonClick(e, node.guideId)
                              }
                              onDoubleClick={(e) => e.stopPropagation()}
                              onMouseEnter={() =>
                                setHoveredToggleKey(node.instanceKey)
                              }
                              onMouseLeave={() =>
                                setHoveredToggleKey((prev) =>
                                  prev === node.instanceKey ? null : prev,
                                )
                              }
                            >
                              <title>{toggleTooltip}</title>
                              <rect
                                x={0.5}
                                y={0.75}
                                width={toggleWidth - 1.5}
                                height={toggleZoneHeight - 1.25}
                                rx={1}
                                fill={
                                  isToggleHovered
                                    ? palette.activeSurface
                                    : "transparent"
                                }
                                style={{ transition: TOGGLE_TRANSITION }}
                              />
                              <line
                                x1={0}
                                y1={1}
                                x2={0}
                                y2={toggleZoneHeight}
                                stroke={toggleDividerStroke}
                                strokeWidth={1}
                                style={{ transition: TOGGLE_TRANSITION }}
                              />
                              <svg
                                x={chevronX}
                                y={toggleMidY - 5}
                                width={10}
                                height={10}
                                viewBox="0 0 10 10"
                                fill="none"
                                stroke={toggleChevronStroke}
                                strokeWidth={1.75}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{ transition: TOGGLE_TRANSITION }}
                                aria-hidden="true"
                              >
                                <path d="M 1.75 3.25 L 5 6.75 L 8.25 3.25" />
                              </svg>
                              <text
                                x={countX}
                                y={toggleMidY + 3.5}
                                textAnchor="start"
                                fill={toggleCountFill}
                                fontSize={10.5}
                                fontWeight={600}
                                style={{
                                  fontFamily: MONO_FONT,
                                  transition: TOGGLE_TRANSITION,
                                }}
                              >
                                {node.childCount}
                              </text>
                            </g>
                          </>
                        ) : (
                          <>
                            {/* Collapsed parent or Leaf tile */}
                            <text
                              x={node.x + 10}
                              y={node.y + 13}
                              fill={palette.scopeText}
                              fontSize={8}
                              fontWeight={600}
                              letterSpacing="0.08em"
                              style={{
                                fontFamily:
                                  "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
                              }}
                            >
                              {node.scopeLabel}
                            </text>

                            {/* Shared reuse indicator (×N) */}
                            {isShared && (
                              <text
                                x={
                                  hasChildren
                                    ? toggleX - 7
                                    : node.x + node.width - 9
                                }
                                y={node.y + 13}
                                textAnchor="end"
                                fill={
                                  isHovered || isLit
                                    ? palette.activeStroke
                                    : palette.reuseText
                                }
                                fontSize={9}
                                fontWeight={600}
                                style={{
                                  fontFamily:
                                    "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
                                }}
                              >
                                {`×${node.parentCount}`}
                              </text>
                            )}

                            {/* Guide ID (1–2 wrapped lines) */}
                            {node.labelLines.map((line, idx) => (
                              <text
                                key={idx}
                                x={node.x + 10}
                                y={
                                  node.labelLines.length === 1
                                    ? node.y + (hasChildren ? 34 : 31)
                                    : node.y + 27 + idx * 13
                                }
                                fill={
                                  isSelected
                                    ? palette.labelSelected
                                    : isHovered
                                      ? palette.labelHover
                                      : palette.labelText
                                }
                                fontSize={11}
                                fontWeight={isSelected ? 600 : 500}
                                style={{ fontFamily: MONO_FONT }}
                              >
                                {line}
                              </text>
                            ))}

                            {/* Expand action zone (›N) for collapsed parents */}
                            {hasChildren && (
                              <g
                                transform={`translate(${toggleX}, ${node.y})`}
                                onClick={(e) =>
                                  handleToggleButtonClick(e, node.guideId)
                                }
                                onDoubleClick={(e) => e.stopPropagation()}
                                onMouseEnter={() =>
                                  setHoveredToggleKey(node.instanceKey)
                                }
                                onMouseLeave={() =>
                                  setHoveredToggleKey((prev) =>
                                    prev === node.instanceKey ? null : prev,
                                  )
                                }
                              >
                                <title>{toggleTooltip}</title>
                                <rect
                                  x={0.5}
                                  y={0.75}
                                  width={toggleWidth - 1.5}
                                  height={toggleZoneHeight - 1.5}
                                  rx={1}
                                  fill={
                                    isToggleHovered
                                      ? palette.activeSurface
                                      : "transparent"
                                  }
                                  style={{ transition: TOGGLE_TRANSITION }}
                                />
                                <line
                                  x1={0}
                                  y1={1}
                                  x2={0}
                                  y2={toggleZoneHeight - 1}
                                  stroke={toggleDividerStroke}
                                  strokeWidth={1}
                                  style={{ transition: TOGGLE_TRANSITION }}
                                />
                                <svg
                                  x={chevronX}
                                  y={toggleMidY - 5}
                                  width={10}
                                  height={10}
                                  viewBox="0 0 10 10"
                                  fill="none"
                                  stroke={toggleChevronStroke}
                                  strokeWidth={1.75}
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  style={{ transition: TOGGLE_TRANSITION }}
                                  aria-hidden="true"
                                >
                                  <path d="M 3.25 1.75 L 6.75 5 L 3.25 8.25" />
                                </svg>
                                <text
                                  x={countX}
                                  y={toggleMidY + 3.5}
                                  textAnchor="start"
                                  fill={toggleCountFill}
                                  fontSize={10.5}
                                  fontWeight={600}
                                  style={{
                                    fontFamily: MONO_FONT,
                                    transition: TOGGLE_TRANSITION,
                                  }}
                                >
                                  {node.childCount}
                                </text>
                              </g>
                            )}
                          </>
                        )}

                        <title>
                          {`${node.guideId} (${node.scope}) • ${node.lineCount} lines` +
                            (node.prereqCount > 0
                              ? ` • ${node.prereqCount} prereq(s)`
                              : "") +
                            (node.childCount > 0
                              ? ` • ${node.childCount} sub-guide(s)`
                              : "") +
                            (isShared
                              ? ` • shared in ${node.parentCount} parents`
                              : "")}
                        </title>
                      </g>
                    );
                  })}

                  {/* Prerequisite arrows connecting siblings at this nesting depth (inactive first, highlighted elevated with halo) */}
                  {layer.edges
                    .filter((edge) => !highlightedEdgeIds.has(edge.id))
                    .map((edge) => (
                      <path
                        key={edge.id}
                        d={edge.path}
                        fill="none"
                        stroke={palette.edgeInactive}
                        strokeWidth={1.5}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        markerEnd="url(#bp-arrow)"
                        opacity={hasActiveHighlight ? 0.32 : 0.78}
                        pointerEvents="none"
                      />
                    ))}
                  {layer.edges
                    .filter((edge) => highlightedEdgeIds.has(edge.id))
                    .map((edge) => {
                      const haloStroke =
                        layer.depth === 0
                          ? "var(--color-primary)"
                          : `var(--blueprint-depth-${Math.min(layer.depth - 1, 3)})`;
                      return (
                        <g key={edge.id} pointerEvents="none">
                          <path
                            d={edge.path}
                            fill="none"
                            stroke={haloStroke}
                            strokeWidth={5}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            opacity={0.92}
                          />
                          <path
                            d={edge.path}
                            fill="none"
                            stroke={palette.activeStroke}
                            strokeWidth={2}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            markerEnd="url(#bp-arrow-active)"
                            opacity={1}
                          />
                        </g>
                      );
                    })}
                </g>
              ))}
            </g>
          </svg>
        )}

        {/* Bottom-left Zoom HUD */}
        <div
          data-blueprint-interactive="true"
          className="absolute bottom-3 left-3 inline-flex items-center bg-surface/95 border border-border rounded-[2px] p-0.5 gap-0.5 shadow-[var(--shadow-float)]"
        >
          <button
            type="button"
            className="h-6 w-6 flex items-center justify-center rounded-[2px] bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-xs font-semibold cursor-pointer"
            onClick={() => zoomBy(1.2)}
            title="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className="h-6 w-6 flex items-center justify-center rounded-[2px] bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-xs font-semibold cursor-pointer"
            onClick={() => zoomBy(1 / 1.2)}
            title="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            className="h-6 px-1.5 rounded-[2px] bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-[10px] font-mono cursor-pointer"
            onClick={() => {
              cancelAnimation();
              setTransform((prev) => ({ ...prev, scale: 1 }));
            }}
            title="Reset zoom to 100%"
          >
            {Math.round(transform.scale * 100)}%
          </button>
          <div className="w-px h-3.5 bg-border mx-0.5" />
          <button
            type="button"
            className="h-6 px-1.5 rounded-[2px] bg-transparent border-none text-muted hover:text-main hover:bg-card-hover text-[10px] font-medium cursor-pointer"
            onClick={() => fitToView(true)}
            title="Fit map to screen (F)"
          >
            Fit
          </button>
        </div>

        {/* Bottom-right Compact Legend */}
        <div
          data-blueprint-interactive="true"
          className="hidden sm:flex items-center gap-3 absolute bottom-[calc(12px+var(--corner-space))] right-3 bg-surface/92 border border-border rounded-[2px] px-2.5 py-1.5 text-[10px] text-muted shadow-[var(--shadow-float)] pointer-events-none"
        >
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-silver">→</span>
            <span>Prerequisite</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-0.5 font-mono text-[9.5px] font-semibold text-body">
              <svg
                width="9"
                height="9"
                viewBox="0 0 10 10"
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M 3.25 1.75 L 6.75 5 L 3.25 8.25" />
              </svg>
              N
            </span>
            <span>Expand / collapse</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2.5 h-2.5 border border-dim rounded-[1px]" />
            <span>Nested sub-guides</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[9.5px] text-silver font-semibold">
              ×N
            </span>
            <span>Shared</span>
          </div>
        </div>

        {overlaySlot}
      </div>
    </main>
  );
});

export default MetroMapView;
