import {
  buildBlueprintLayout,
  type BlueprintEdge,
  type BlueprintGuideInput,
  type BlueprintLayout,
  type BlueprintNode,
} from "../../../packages/qst-ui/src/stores/blueprintLayout";

const SVG_NS = "http://www.w3.org/2000/svg";
const FRAME_HEADER_HEIGHT = 38;
const TOGGLE_ZONE_WIDTH = 44;
const MONO_FONT =
  "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)";

const INITIAL_SCALE = 0.88;
const MIN_SCALE = 0.4;
const MAX_SCALE = 1.8;

const SAMPLE_SCOPES = ["concept", "topic"];

const SAMPLE_GUIDES: BlueprintGuideInput[] = [
  {
    id: "precalculus",
    scope: "topic",
    line_count: 42,
    prerequisites: [],
    sub_guides: [{ guide: "limits" }, { guide: "continuity" }],
  },
  {
    id: "limits",
    scope: "concept",
    line_count: 54,
    prerequisites: [],
    sub_guides: [],
  },
  {
    id: "continuity",
    scope: "concept",
    line_count: 46,
    prerequisites: ["limits"],
    sub_guides: [],
  },
  {
    id: "differentiation",
    scope: "topic",
    line_count: 28,
    prerequisites: ["precalculus"],
    sub_guides: [{ guide: "derivatives" }, { guide: "chain-rule" }],
  },
  {
    id: "derivatives",
    scope: "concept",
    line_count: 64,
    prerequisites: [],
    sub_guides: [],
  },
  {
    id: "chain-rule",
    scope: "concept",
    line_count: 58,
    prerequisites: ["derivatives"],
    sub_guides: [],
  },
  {
    id: "integration",
    scope: "topic",
    line_count: 34,
    prerequisites: ["differentiation"],
    sub_guides: [{ guide: "antiderivatives" }, { guide: "u-substitution" }],
  },
  {
    id: "antiderivatives",
    scope: "concept",
    line_count: 52,
    prerequisites: [],
    sub_guides: [],
  },
  {
    id: "u-substitution",
    scope: "concept",
    line_count: 49,
    prerequisites: ["antiderivatives"],
    sub_guides: [],
  },
];

const EXPANDABLE_IDS = SAMPLE_GUIDES.filter((g) => g.sub_guides.length > 0).map(
  (g) => g.id,
);

interface Camera {
  x: number;
  y: number;
  scale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function depthFillFor(depth: number): string {
  return `var(--blueprint-depth-${Math.min(Math.max(depth, 0), 3)})`;
}

function haloStrokeFor(depth: number): string {
  return depth === 0
    ? "var(--color-primary)"
    : `var(--blueprint-depth-${Math.min(depth - 1, 3)})`;
}

export function initBlueprintPreview(): void {
  const viewport = document.getElementById("blueprint-viewport");
  const svg = document.getElementById("blueprint-svg") as SVGSVGElement | null;
  const statusEl = document.getElementById("blueprint-status");
  const toggleAllBtn = document.getElementById(
    "blueprint-toggle-all",
  ) as HTMLButtonElement | null;
  const zoomInBtn = document.getElementById(
    "blueprint-zoom-in",
  ) as HTMLButtonElement | null;
  const zoomOutBtn = document.getElementById(
    "blueprint-zoom-out",
  ) as HTMLButtonElement | null;
  const zoomResetBtn = document.getElementById(
    "blueprint-zoom-reset",
  ) as HTMLButtonElement | null;
  const zoomFitBtn = document.getElementById(
    "blueprint-zoom-fit",
  ) as HTMLButtonElement | null;

  if (!viewport || !svg) return;

  const expandedIds = new Set<string>(["differentiation"]);
  let selectedGuideId: string | null = "chain-rule";
  let currentLayout: BlueprintLayout | null = null;
  let camera: Camera = { x: 0, y: 0, scale: INITIAL_SCALE };
  let hasInitialCentered = false;

  // Persistent SVG layers updated without rebuilding defs on pan/zoom
  let dotPatternEl: SVGPatternElement | null = null;
  let worldGroupEl: SVGGElement | null = null;

  const guidesById = new Map<string, BlueprintGuideInput>(
    SAMPLE_GUIDES.map((g) => [g.id, g]),
  );

  const unlocksById = new Map<string, string[]>();
  for (const g of SAMPLE_GUIDES) {
    for (const prereq of g.prerequisites) {
      const list = unlocksById.get(prereq) ?? [];
      list.push(g.id);
      unlocksById.set(prereq, list);
    }
  }

  const getViewportSize = () => {
    const rect = viewport.getBoundingClientRect();
    return {
      width: rect.width > 0 ? rect.width : 540,
      height: rect.height > 0 ? rect.height : 340,
      isVisible: rect.width > 0 && rect.height > 0,
    };
  };

  const applyCamera = () => {
    const tx = Math.round(camera.x * 10) / 10;
    const ty = Math.round(camera.y * 10) / 10;
    const sc = Math.round(camera.scale * 1000) / 1000;
    if (worldGroupEl) {
      worldGroupEl.setAttribute(
        "transform",
        `translate(${tx} ${ty}) scale(${sc})`,
      );
    }
    if (dotPatternEl) {
      dotPatternEl.setAttribute(
        "patternTransform",
        `translate(${tx} ${ty}) scale(${sc})`,
      );
    }
    if (zoomResetBtn) {
      zoomResetBtn.textContent = `${Math.round(camera.scale * 100)}%`;
    }
  };

  const centerOnGuide = (guideId: string, scale = INITIAL_SCALE) => {
    if (!currentLayout) return;
    const { width, height } = getViewportSize();
    const target =
      currentLayout.nodes.find((n) => n.guideId === guideId) ??
      currentLayout.nodes[0];
    if (!target) return;

    const cx = target.x + target.width / 2;
    const cy = target.y + target.height / 2;
    camera = {
      x: width / 2 - cx * scale,
      y: height / 2 - cy * scale,
      scale,
    };
    applyCamera();
  };

  const fitToViewport = () => {
    if (!currentLayout || currentLayout.nodes.length === 0) return;
    const { width, height } = getViewportSize();
    const pad = 20;
    const availW = Math.max(120, width - pad * 2);
    const availH = Math.max(120, height - pad * 2);
    const scale = clamp(
      Math.min(
        availW / currentLayout.bounds.width,
        availH / currentLayout.bounds.height,
        1.05,
      ),
      MIN_SCALE,
      MAX_SCALE,
    );
    camera = {
      x: (width - currentLayout.bounds.width * scale) / 2,
      y: (height - currentLayout.bounds.height * scale) / 2,
      scale,
    };
    applyCamera();
  };

  const zoomAround = (factor: number, clientX?: number, clientY?: number) => {
    const rect = viewport.getBoundingClientRect();
    const anchorX =
      clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const anchorY =
      clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const nextScale = clamp(camera.scale * factor, MIN_SCALE, MAX_SCALE);
    const ratio = nextScale / camera.scale;
    camera = {
      x: anchorX - (anchorX - camera.x) * ratio,
      y: anchorY - (anchorY - camera.y) * ratio,
      scale: nextScale,
    };
    applyCamera();
  };

  const updateToggleAllLabel = () => {
    if (!toggleAllBtn) return;
    const allExpanded = EXPANDABLE_IDS.every((id) => expandedIds.has(id));
    toggleAllBtn.textContent = allExpanded ? "Collapse All" : "Expand All";
  };

  const updateStatus = () => {
    if (!statusEl) return;
    if (!selectedGuideId) {
      statusEl.textContent = "Click a frame or tile to inspect prerequisites";
      return;
    }
    const guide = guidesById.get(selectedGuideId);
    if (!guide) return;

    const reqs =
      guide.prerequisites.length > 0 ? guide.prerequisites.join(", ") : "None";
    const unlocks =
      (unlocksById.get(guide.id) ?? []).length > 0
        ? (unlocksById.get(guide.id) ?? []).join(", ")
        : "None";
    const subCount = guide.sub_guides.length;
    const subSuffix = subCount > 0 ? ` · ${subCount} sub-guides` : "";
    statusEl.textContent = `${guide.id} · Requires: ${reqs} · Unlocks: ${unlocks}${subSuffix}`;
  };

  const render = () => {
    const layout = buildBlueprintLayout({
      guides: SAMPLE_GUIDES,
      scopes: SAMPLE_SCOPES,
      expandedIds,
      expandAll: false,
      selectedGuideId,
    });
    currentLayout = layout;

    // Redrawing replaces every element, so remember which control had focus
    const focusKey = svg.contains(document.activeElement)
      ? document.activeElement?.getAttribute("data-focus-key")
      : null;

    svg.innerHTML = "";

    // Defs: infinite blueprint dot-grid pattern + inactive/active arrowheads
    const defs = svgEl("defs");

    dotPatternEl = svgEl("pattern", {
      id: "bp-preview-dots",
      width: 20,
      height: 20,
      patternUnits: "userSpaceOnUse",
    });
    dotPatternEl.appendChild(
      svgEl("circle", {
        cx: 1,
        cy: 1,
        r: 1,
        fill: "var(--color-border)",
        opacity: 0.72,
      }),
    );
    defs.appendChild(dotPatternEl);

    const makeArrow = (id: string, color: string) => {
      const marker = svgEl("marker", {
        id,
        viewBox: "0 0 10 10",
        refX: 8.5,
        refY: 5,
        markerWidth: 6.5,
        markerHeight: 6.5,
        orient: "auto-start-reverse",
      });
      marker.appendChild(
        svgEl("path", {
          d: "M 1.5 1.75 L 8.5 5 L 1.5 8.25 z",
          fill: color,
        }),
      );
      return marker;
    };

    defs.appendChild(
      makeArrow("bp-preview-arrow", "var(--blueprint-edge-inactive)"),
    );
    defs.appendChild(
      makeArrow("bp-preview-arrow-active", "var(--color-accent)"),
    );
    svg.appendChild(defs);

    // Full-viewport dot-grid backdrop
    svg.appendChild(
      svgEl("rect", {
        x: 0,
        y: 0,
        width: "100%",
        height: "100%",
        fill: "url(#bp-preview-dots)",
      }),
    );

    worldGroupEl = svgEl("g", { id: "bp-preview-world" });

    // Determine highlighted edges and connected nodes
    const highlightedEdgeIds = new Set<string>();
    const connectedGuideIds = new Set<string>();
    if (selectedGuideId) {
      for (const edge of layout.edges) {
        if (
          edge.sourceGuideId === selectedGuideId ||
          edge.targetGuideId === selectedGuideId
        ) {
          highlightedEdgeIds.add(edge.id);
          connectedGuideIds.add(edge.sourceGuideId);
          connectedGuideIds.add(edge.targetGuideId);
        }
      }
    }
    const hasActiveHighlight = highlightedEdgeIds.size > 0;

    // Group nodes and edges by nesting depth
    const maxDepth = Math.max(
      layout.maxDepth,
      ...layout.edges.map((e) => e.depth),
      0,
    );

    for (let depth = 0; depth <= maxDepth; depth++) {
      const layerGroup = svgEl("g", { "data-depth": depth });
      const depthNodes = layout.nodes.filter((n) => n.depth === depth);
      const depthEdges = layout.edges.filter((e) => e.depth === depth);

      for (const node of depthNodes) {
        layerGroup.appendChild(
          renderNode(node, {
            isSelected: node.guideId === selectedGuideId,
            isLit:
              connectedGuideIds.has(node.guideId) &&
              node.guideId !== selectedGuideId,
            onSelect: (guideId) => {
              selectedGuideId = guideId;
              render();
            },
            onToggleExpand: (guideId) => {
              if (expandedIds.has(guideId)) {
                expandedIds.delete(guideId);
                const parent = guidesById.get(guideId);
                if (
                  selectedGuideId &&
                  parent?.sub_guides.some((sg) => sg.guide === selectedGuideId)
                ) {
                  selectedGuideId = guideId;
                }
              } else {
                expandedIds.add(guideId);
              }
              render();
              centerOnGuide(guideId, camera.scale);
            },
          }),
        );
      }

      for (const edge of depthEdges) {
        if (highlightedEdgeIds.has(edge.id)) continue;
        layerGroup.appendChild(renderInactiveEdge(edge, hasActiveHighlight));
      }

      for (const edge of depthEdges) {
        if (!highlightedEdgeIds.has(edge.id)) continue;
        layerGroup.appendChild(renderActiveEdge(edge, depth));
      }

      worldGroupEl.appendChild(layerGroup);
    }

    svg.appendChild(worldGroupEl);

    if (focusKey) {
      svg
        .querySelector<SVGElement>(`[data-focus-key="${CSS.escape(focusKey)}"]`)
        ?.focus({ preventScroll: true });
    }

    if (!hasInitialCentered) {
      const { isVisible } = getViewportSize();
      centerOnGuide("differentiation", INITIAL_SCALE);
      if (isVisible) {
        hasInitialCentered = true;
      }
    } else {
      applyCamera();
    }

    updateToggleAllLabel();
    updateStatus();
  };

  // Re-center accurately the first time the Blueprint Map tab becomes visible
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      const { isVisible } = getViewportSize();
      if (isVisible && !hasInitialCentered) {
        hasInitialCentered = true;
        centerOnGuide("differentiation", INITIAL_SCALE);
      }
    });
    ro.observe(viewport);
  }

  // Click-drag panning (preserves node/toggle clicks when pointer movement <= 4px)
  let dragState: {
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null = null;

  viewport.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const target = e.target as Element | null;
    if (
      target?.closest('[data-bp-hud="true"]') ||
      target?.closest(".bp-preview-toggle")
    ) {
      return;
    }
    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: camera.x,
      origY: camera.y,
      moved: false,
    };
  });

  window.addEventListener("pointermove", (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.moved && Math.hypot(dx, dy) > 4) {
      dragState.moved = true;
      viewport.classList.add("is-panning");
    }
    if (dragState.moved) {
      camera = {
        ...camera,
        x: dragState.origX + dx,
        y: dragState.origY + dy,
      };
      applyCamera();
    }
  });

  const endDrag = (e: PointerEvent) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const wasDragging = dragState.moved;
    dragState = null;
    viewport.classList.remove("is-panning");
    if (wasDragging) {
      // Suppress synthetic click on a node immediately after a drag-pan
      const swallowClick = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      viewport.addEventListener("click", swallowClick, {
        capture: true,
        once: true,
      });
      window.setTimeout(() => {
        viewport.removeEventListener("click", swallowClick, { capture: true });
      }, 0);
    }
  };

  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);

  // Ctrl/Cmd + wheel (or trackpad pinch) zooms around cursor; bare wheel scrolls page normally
  viewport.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomAround(factor, e.clientX, e.clientY);
    },
    { passive: false },
  );

  // Zoom HUD buttons
  zoomInBtn?.addEventListener("click", () => zoomAround(1.18));
  zoomOutBtn?.addEventListener("click", () => zoomAround(1 / 1.18));
  zoomResetBtn?.addEventListener("click", () =>
    centerOnGuide("differentiation", INITIAL_SCALE),
  );
  zoomFitBtn?.addEventListener("click", () => fitToViewport());

  toggleAllBtn?.addEventListener("click", () => {
    const allExpanded = EXPANDABLE_IDS.every((id) => expandedIds.has(id));
    expandedIds.clear();
    if (!allExpanded) {
      for (const id of EXPANDABLE_IDS) expandedIds.add(id);
    } else if (
      selectedGuideId &&
      !EXPANDABLE_IDS.includes(selectedGuideId)
    ) {
      selectedGuideId = "differentiation";
    }
    render();
    centerOnGuide(selectedGuideId ?? "differentiation", camera.scale);
  });

  render();
}

function renderNode(
  node: BlueprintNode,
  opts: {
    isSelected: boolean;
    isLit: boolean;
    onSelect: (guideId: string) => void;
    onToggleExpand: (guideId: string) => void;
  },
): SVGGElement {
  const { isSelected, isLit, onSelect, onToggleExpand } = opts;
  const hasChildren = node.childCount > 0;
  const toggleWidth = TOGGLE_ZONE_WIDTH;
  const toggleX = node.x + node.width - toggleWidth;
  const toggleZoneHeight = node.isExpanded ? FRAME_HEADER_HEIGHT : node.height;
  const toggleMidY = toggleZoneHeight / 2;

  const group = svgEl("g", {
    class: `bp-preview-node${isSelected ? " is-selected" : ""}${isLit ? " is-lit" : ""}`,
    tabindex: 0,
    role: "button",
    "data-focus-key": `node:${node.instanceKey}`,
    "aria-label": `${node.guideId} (${node.scope})${hasChildren ? `, ${node.childCount} sub-guides` : ""}`,
  });

  group.addEventListener("click", (e) => {
    e.stopPropagation();
    onSelect(node.guideId);
  });

  group.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(node.guideId);
    }
  });

  // Outer architectural frame
  group.appendChild(
    svgEl("rect", {
      class: "bp-preview-frame",
      x: node.x,
      y: node.y,
      width: node.width,
      height: node.height,
      rx: 2,
      fill: depthFillFor(node.depth),
      stroke:
        isSelected || isLit ? "var(--color-accent)" : "var(--color-border)",
      "stroke-width": isSelected ? 1.6 : isLit ? 1.3 : 1,
    }),
  );

  // Left 3px accent bar on selected node ("you are here" pin)
  if (isSelected) {
    group.appendChild(
      svgEl("rect", {
        x: node.x,
        y: node.y,
        width: 3,
        height: node.isExpanded ? FRAME_HEADER_HEIGHT : node.height,
        fill: "var(--color-accent)",
      }),
    );
  }

  if (node.isExpanded) {
    group.appendChild(
      svgEl("line", {
        x1: node.x,
        y1: node.y + FRAME_HEADER_HEIGHT,
        x2: node.x + node.width,
        y2: node.y + FRAME_HEADER_HEIGHT,
        stroke: "var(--color-border-subtle)",
        "stroke-width": 1,
      }),
    );

    const scopeText = svgEl("text", {
      x: node.x + 12,
      y: node.y + 13,
      fill: "var(--color-dim)",
      "font-size": 8.5,
      "font-weight": 600,
      "letter-spacing": "0.08em",
      "font-family": MONO_FONT,
    });
    scopeText.textContent = node.scopeLabel;
    group.appendChild(scopeText);

    const titleText = svgEl("text", {
      x: node.x + 12,
      y: node.y + 29,
      fill: isSelected ? "var(--color-main)" : "var(--color-body)",
      "font-size": node.depth === 0 ? 12.5 : 11.5,
      "font-weight": isSelected ? 600 : 500,
      "font-family": MONO_FONT,
    });
    titleText.textContent = node.guideId;
    group.appendChild(titleText);
  } else {
    const scopeText = svgEl("text", {
      x: node.x + 10,
      y: node.y + 13,
      fill: "var(--color-dim)",
      "font-size": 8,
      "font-weight": 600,
      "letter-spacing": "0.08em",
      "font-family": MONO_FONT,
    });
    scopeText.textContent = node.scopeLabel;
    group.appendChild(scopeText);

    node.labelLines.forEach((line, idx) => {
      const label = svgEl("text", {
        x: node.x + 10,
        y:
          node.labelLines.length === 1
            ? node.y + (hasChildren ? 34 : 31)
            : node.y + 27 + idx * 13,
        fill: isSelected ? "var(--color-main)" : "var(--color-body)",
        "font-size": 11,
        "font-weight": isSelected ? 600 : 500,
        "font-family": MONO_FONT,
      });
      label.textContent = line;
      group.appendChild(label);
    });
  }

  // Collapse / expand action zone for parent frames
  if (hasChildren) {
    const toggleGroup = svgEl("g", {
      class: "bp-preview-toggle",
      transform: `translate(${toggleX}, ${node.y})`,
      role: "button",
      tabindex: 0,
      "data-focus-key": `toggle:${node.instanceKey}`,
      "aria-label": node.isExpanded
        ? `Collapse ${node.guideId} (${node.childCount} sub-guides)`
        : `Expand ${node.guideId} (${node.childCount} sub-guides)`,
    });

    const handleToggle = (e: Event) => {
      e.stopPropagation();
      onToggleExpand(node.guideId);
    };

    toggleGroup.addEventListener("click", handleToggle);
    toggleGroup.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleToggle(e);
      }
    });

    toggleGroup.appendChild(
      svgEl("rect", {
        class: "bp-preview-toggle-bg",
        x: 0.5,
        y: 0.75,
        width: toggleWidth - 1.5,
        height: toggleZoneHeight - 1.5,
        rx: 1,
      }),
    );

    toggleGroup.appendChild(
      svgEl("line", {
        x1: 0,
        y1: 1,
        x2: 0,
        y2: toggleZoneHeight - 1,
        stroke: "var(--color-border-subtle)",
        "stroke-width": 1,
      }),
    );

    const chevron = svgEl("path", {
      d: node.isExpanded
        ? `M 11 ${toggleMidY - 2} L 14.5 ${toggleMidY + 2} L 18 ${toggleMidY - 2}`
        : `M 12.5 ${toggleMidY - 3.5} L 16.5 ${toggleMidY} L 12.5 ${toggleMidY + 3.5}`,
      fill: "none",
      stroke: node.isExpanded ? "var(--color-muted)" : "var(--color-accent)",
      "stroke-width": 1.75,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    });
    toggleGroup.appendChild(chevron);

    const countText = svgEl("text", {
      x: 24,
      y: toggleMidY + 3.5,
      fill: node.isExpanded ? "var(--color-muted)" : "var(--color-body)",
      "font-size": 10.5,
      "font-weight": 600,
      "font-family": MONO_FONT,
    });
    countText.textContent = String(node.childCount);
    toggleGroup.appendChild(countText);

    group.appendChild(toggleGroup);
  }

  return group;
}

function renderInactiveEdge(
  edge: BlueprintEdge,
  hasActiveHighlight: boolean,
): SVGPathElement {
  return svgEl("path", {
    d: edge.path,
    fill: "none",
    stroke: "var(--blueprint-edge-inactive)",
    "stroke-width": 1.5,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
    "marker-end": "url(#bp-preview-arrow)",
    opacity: hasActiveHighlight ? 0.36 : 0.78,
    "pointer-events": "none",
  });
}

function renderActiveEdge(edge: BlueprintEdge, depth: number): SVGGElement {
  const g = svgEl("g", { "pointer-events": "none" });
  g.appendChild(
    svgEl("path", {
      d: edge.path,
      fill: "none",
      stroke: haloStrokeFor(depth),
      "stroke-width": 5,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      opacity: 0.92,
    }),
  );
  g.appendChild(
    svgEl("path", {
      d: edge.path,
      fill: "none",
      stroke: "var(--color-accent)",
      "stroke-width": 2,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      "marker-end": "url(#bp-preview-arrow-active)",
    }),
  );
  return g;
}
