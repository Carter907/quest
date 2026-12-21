import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { observer } from "mobx-react-lite";
import { studio } from "../../state";
import {
  formatGuideIssueTooltip,
  getFolderIssueSummary,
  getGuideIssueMap
} from "../../stores/graphHelpers";
import { buildGuideTree, type GuideFolderNode } from "../../stores/guideTree";
import { normalizeFolderPath } from "../../stores/quizTree";
import type { graph } from "../../../wailsjs/go/models";

interface RowMenuState {
  guideId: string;
  x: number;
  y: number;
}

interface DraggedGuideState {
  id: string;
  folderPath: string;
}

const GuideSidebar = observer(function GuideSidebar() {
  const [selectedScope, setSelectedScope] = useState<string>("all");
  const [guideSearchQuery, setGuideSearchQuery] = useState<string>("");
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null);
  const [draggedGuide, setDraggedGuide] = useState<DraggedGuideState | null>(
    null,
  );
  // null = no active drop target, "" = workspace root, "a/b" = folder path
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hoverExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const hoverExpandPathRef = useRef<string | null>(null);

  const activeGraph = studio.graph;
  const viewMode = studio.layout.guideSidebarViewMode;
  const collapsedFolders = studio.layout.guideSidebarCollapsedFolders;

  useEffect(() => {
    return () => {
      if (hoverExpandTimerRef.current) {
        clearTimeout(hoverExpandTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!rowMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setRowMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRowMenu(null);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [rowMenu]);

  const workspaceHasFolders = useMemo(
    () =>
      studio.guideFolders.length > 0 ||
      (activeGraph?.guides || []).some((g) => Boolean(g.folder_path)),
    [studio.guideFolders.length, activeGraph?.guides],
  );

  // If workspace becomes flat, fall back to flat view automatically
  const effectiveViewMode = workspaceHasFolders ? viewMode : "flat";

  const q = guideSearchQuery.trim().toLowerCase();
  const isFiltering = Boolean(q) || selectedScope !== "all";
  const filteredGuides: graph.GuideSummaryDTO[] = useMemo(() => {
    if (!activeGraph) return [];
    return activeGraph.guides.filter((g) => {
      const matchesScope = selectedScope === "all" || g.scope === selectedScope;
      const matchesQuery =
        !q ||
        g.id.toLowerCase().includes(q) ||
        g.scope.toLowerCase().includes(q) ||
        (g.folder_path || "").toLowerCase().includes(q);
      return matchesScope && matchesQuery;
    });
  }, [activeGraph, selectedScope, q]);

  const guideTree = useMemo(
    () =>
      effectiveViewMode === "tree"
        ? buildGuideTree(filteredGuides, isFiltering ? [] : studio.guideFolders)
        : null,
    [effectiveViewMode, filteredGuides, isFiltering, studio.guideFolders],
  );

  const treeFolderPaths = guideTree?.allFolderPaths || [];
  const allFoldersCollapsed =
    treeFolderPaths.length > 0 &&
    treeFolderPaths.every((path) => collapsedFolders.has(path));

  const issueMap = useMemo(
    () => getGuideIssueMap(studio.validationResult),
    [studio.validationResult],
  );

  if (!activeGraph) return null;

  function getGuidePracticeStats(guideId: string) {
    let attempted = 0;
    let correct = 0;
    if (studio.practice.practiceHistory) {
      for (const rec of Object.values(studio.practice.practiceHistory)) {
        if (rec.guide_id === guideId) {
          if (rec.attempts > 0) attempted++;
          if (rec.last_correct) correct++;
        }
      }
    }
    return { attempted, correct };
  }

  function toggleFolder(path: string) {
    studio.layout.toggleGuideSidebarFolder(path);
  }

  function toggleAllFolders() {
    if (treeFolderPaths.length === 0) return;
    if (allFoldersCollapsed) {
      studio.layout.setGuideSidebarCollapsedFolders([]);
    } else {
      studio.layout.setGuideSidebarCollapsedFolders(treeFolderPaths);
    }
  }

  function clearHoverExpandTimer() {
    if (hoverExpandTimerRef.current) {
      clearTimeout(hoverExpandTimerRef.current);
      hoverExpandTimerRef.current = null;
    }
    hoverExpandPathRef.current = null;
  }

  function scheduleHoverExpand(folderPath: string) {
    if (!folderPath || !collapsedFolders.has(folderPath)) {
      clearHoverExpandTimer();
      return;
    }
    if (hoverExpandPathRef.current === folderPath) return;
    clearHoverExpandTimer();
    hoverExpandPathRef.current = folderPath;
    hoverExpandTimerRef.current = setTimeout(() => {
      studio.layout.expandGuideSidebarFolder(folderPath);
      hoverExpandTimerRef.current = null;
      hoverExpandPathRef.current = null;
    }, 500);
  }

  function expandFolderWithAncestors(folderPath: string) {
    studio.layout.expandGuideSidebarFolder(folderPath, true);
  }

  function clearDragState() {
    clearHoverExpandTimer();
    setDraggedGuide(null);
    setDragOverTarget(null);
  }

  function handleGuideDragStart(
    e: DragEvent<HTMLDivElement>,
    guide: graph.GuideSummaryDTO,
  ) {
    if (effectiveViewMode !== "tree") return;
    const currentFolder = normalizeFolderPath(guide.folder_path);
    setRowMenu(null);
    setDraggedGuide({ id: guide.id, folderPath: currentFolder });
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", guide.id);
  }

  function handleTargetDragOver(
    e: DragEvent<HTMLElement>,
    targetFolder: string,
    autoExpand = false,
  ) {
    if (!draggedGuide || effectiveViewMode !== "tree") return;
    e.stopPropagation();
    if (draggedGuide.folderPath === targetFolder) {
      if (dragOverTarget !== null) setDragOverTarget(null);
      clearHoverExpandTimer();
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverTarget !== targetFolder) {
      setDragOverTarget(targetFolder);
    }
    if (autoExpand && targetFolder) {
      scheduleHoverExpand(targetFolder);
    } else {
      clearHoverExpandTimer();
    }
  }

  function handleTargetDrop(
    e: DragEvent<HTMLElement>,
    targetFolder: string,
  ) {
    if (!draggedGuide || effectiveViewMode !== "tree") return;
    e.preventDefault();
    e.stopPropagation();
    const moving = draggedGuide;
    clearDragState();
    if (moving.folderPath === targetFolder) return;

    const performMove = async () => {
      try {
        const res = await studio.moveGuide(moving.id, targetFolder);
        if (!res.saved) {
          const firstErr = (res.validation?.issues || []).find(
            (iss) => iss.severity === "error",
          );
          studio.layout.showToast(`Could not move "${moving.id}"`, {
            detail: firstErr?.message || "Move failed",
            tone: "error",
          });
          return;
        }
        if (targetFolder) {
          expandFolderWithAncestors(targetFolder);
        }
      } catch (err: any) {
        studio.layout.showToast(`Could not move "${moving.id}"`, {
          detail: String(err?.message || err || "Move failed"),
          tone: "error",
        });
      }
    };

    if (
      studio.editor.isGuideDraftDirty &&
      studio.editor.guideDraft?.guideId === moving.id
    ) {
      studio.editor.runWithUnsavedGuard(`move "${moving.id}"`, performMove);
    } else {
      void performMove();
    }
  }

  function openMenuAt(guideId: string, clientX: number, clientY: number) {
    const menuWidth = 160;
    const menuHeight = 140;
    const x = Math.min(clientX, Math.max(8, window.innerWidth - menuWidth - 8));
    const y = Math.min(
      clientY,
      Math.max(8, window.innerHeight - menuHeight - 8),
    );
    setRowMenu({ guideId, x, y });
  }

  function renderGuideRow(guide: graph.GuideSummaryDTO) {
    const stats = getGuidePracticeStats(guide.id);
    const isSelected = guide.id === studio.selectedGuideId;
    const issues = issueMap.get(guide.id);
    const menuOpenForThis = rowMenu?.guideId === guide.id;
    const guideFolder = normalizeFolderPath(guide.folder_path);
    const isDraggingThis = draggedGuide?.id === guide.id;

    return (
      <div
        key={guide.id}
        draggable={effectiveViewMode === "tree"}
        onDragStart={(e) => handleGuideDragStart(e, guide)}
        onDragEnd={clearDragState}
        onDragOver={(e) => handleTargetDragOver(e, guideFolder, false)}
        onDrop={(e) => handleTargetDrop(e, guideFolder)}
        className={`group relative flex items-center w-full border-0 border-l-2 rounded-none transition-colors duration-100 ${
          isSelected
            ? "bg-selection border-l-accent"
            : "bg-transparent border-l-transparent hover:bg-tint"
        } ${isDraggingThis ? "opacity-50" : ""}`}
        onContextMenu={(e) => {
          e.preventDefault();
          openMenuAt(guide.id, e.clientX, e.clientY);
        }}
      >
        <button
          type="button"
          className="flex-1 min-w-0 flex justify-between items-center text-left bg-transparent border-none px-2 py-1.5 cursor-pointer"
          onClick={() => void studio.selectGuide(guide.id)}
          title={
            issues && issues.errors > 0
              ? formatGuideIssueTooltip({
                  ...issues,
                  warnings: 0,
                  warningMessages: []
                })
              : undefined
          }
        >
          <span className="flex items-center gap-1.5 min-w-0 mr-1.5">
            <span
              className={`text-xs whitespace-nowrap overflow-hidden text-ellipsis ${
                isSelected
                  ? "font-semibold text-accent"
                  : "font-medium text-main"
              } ${
                issues && issues.errors > 0
                  ? "underline decoration-dotted decoration-status-error/75 underline-offset-[3px]"
                  : ""
              }`}
            >
              {guide.id}
            </span>
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            {stats.attempted > 0 && (
              <span
                className={`text-[10px] font-mono px-1 rounded-[2px] bg-card border leading-[1.35] ${
                  stats.correct === stats.attempted
                    ? "text-status-success border-status-success/30"
                    : "text-dim border-border"
                }`}
                title={`${stats.correct}/${stats.attempted} questions mastered`}
              >
                {stats.correct}/{stats.attempted}
              </span>
            )}
            {guide.parse_error ? (
              <span
                className="text-[10px] text-status-error uppercase font-semibold shrink-0 group-hover:hidden"
                title={guide.parse_error}
              >
                invalid
              </span>
            ) : guide.scope ? (
              <span className="text-[10px] text-dim uppercase font-semibold shrink-0 group-hover:hidden">
                {guide.scope}
              </span>
            ) : (
              <span
                className="text-[10px] text-status-warn uppercase font-semibold shrink-0 group-hover:hidden"
                title={
                  guide.has_frontmatter === false
                    ? "Missing YAML frontmatter"
                    : "Missing frontmatter scope"
                }
              >
                no scope
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          className={`bg-transparent border-none text-dim hover:text-main px-1.5 py-1 text-xs leading-none shrink-0 cursor-pointer transition-opacity ${
            menuOpenForThis
              ? "opacity-100 text-main"
              : "hidden group-hover:inline-flex"
          }`}
          onClick={(e) => {
            e.stopPropagation();
            const rect = (
              e.currentTarget as HTMLElement
            ).getBoundingClientRect();
            openMenuAt(guide.id, rect.right, rect.bottom + 2);
          }}
          title="Guide actions"
          aria-label={`Actions for ${guide.id}`}
        >
          ⋯
        </button>
      </div>
    );
  }

  function renderFolderNode(node: GuideFolderNode, depth = 0) {
    const isCollapsed = !q && collapsedFolders.has(node.path);
    const isDropTarget = dragOverTarget === node.path;
    const folderIssues = isCollapsed
      ? getFolderIssueSummary(node, issueMap)
      : null;
    return (
      <div
        key={node.path}
        className={`flex flex-col gap-px ${depth === 0 ? "mt-1 first:mt-0" : "mt-0.5"}`}
      >
        <div
          onDragOver={(e) => handleTargetDragOver(e, node.path, true)}
          onDrop={(e) => handleTargetDrop(e, node.path)}
          className={`group flex items-center justify-between gap-1 rounded-[3px] px-1.5 py-1 transition-colors ${
            isDropTarget
              ? "bg-selection ring-1 ring-inset ring-accent/60"
              : "bg-card/50 hover:bg-card-hover"
          }`}
        >
          <button
            type="button"
            className="flex-1 min-w-0 flex items-center gap-1.5 bg-transparent border-none p-0 text-left cursor-pointer"
            onClick={() => toggleFolder(node.path)}
            title={
              folderIssues && folderIssues.errors > 0
                ? `${folderIssues.errors} error${folderIssues.errors === 1 ? "" : "s"} in ${folderIssues.errorGuides} guide${folderIssues.errorGuides === 1 ? "" : "s"}`
                : undefined
            }
          >
            <span className="text-[10px] text-dim w-3 text-center shrink-0">
              {isCollapsed ? "▸" : "▾"}
            </span>
            <span
              className={`text-[11px] font-semibold text-muted truncate ${
                folderIssues && folderIssues.errors > 0
                  ? "underline decoration-dotted decoration-status-error/75 underline-offset-[3px]"
                  : ""
              }`}
            >
              {node.name}
            </span>
            <span className="text-[10px] font-mono text-dim shrink-0">
              {node.guideCount}
            </span>
          </button>
          <button
            type="button"
            className="opacity-0 group-hover:opacity-100 bg-transparent border-none text-dim hover:text-main px-1 text-xs leading-none shrink-0 cursor-pointer transition-opacity"
            onClick={(e) => {
              e.stopPropagation();
              studio.openNewGuideModal(node.path);
            }}
            title={`New guide in ${node.path}/`}
          >
            +
          </button>
        </div>

        {!isCollapsed && (
          <div className="ml-[11px] pl-2 border-l border-border-subtle flex flex-col gap-px mb-0.5">
            {node.folders.map((child) => renderFolderNode(child, depth + 1))}
            {node.guides.map((g) => renderGuideRow(g))}
          </div>
        )}
      </div>
    );
  }

  return (
    <aside className="bg-surface border-r border-border flex flex-col overflow-hidden h-full">
      <div className="px-2.5 py-2 border-b border-border flex flex-col gap-1.5">
        <div className="flex justify-between items-center gap-1">
          <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
            Guides ({filteredGuides.length})
          </span>
          <div className="flex items-center gap-0.5">
            {workspaceHasFolders && (
              <button
                type="button"
                className={`w-6 h-6 flex items-center justify-center border-none rounded-[2px] cursor-pointer transition-colors ${
                  effectiveViewMode === "tree"
                    ? "bg-selection text-accent"
                    : "bg-transparent text-dim hover:text-main hover:bg-tint"
                }`}
                onClick={() =>
                  studio.layout.setGuideSidebarViewMode(
                    viewMode === "flat" ? "tree" : "flat",
                  )
                }
                aria-pressed={effectiveViewMode === "tree"}
                aria-label={
                  effectiveViewMode === "tree"
                    ? "Switch to flat list"
                    : "Group by folder"
                }
                title={
                  effectiveViewMode === "tree"
                    ? "Switch to flat list"
                    : "Group by folder"
                }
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
                  <path d="M20 10a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2.5a1 1 0 0 1-.8-.4l-.9-1.2A1 1 0 0 0 15 3h-2a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z" />
                  <path d="M20 21a1 1 0 0 0 1-1v-3a1 1 0 0 0-1-1h-2.9a1 1 0 0 1-.88-.55l-.42-.85a1 1 0 0 0-.92-.6H13a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1Z" />
                  <path d="M3 5a2 2 0 0 0 2 2h3" />
                  <path d="M3 3v13a2 2 0 0 0 2 2h3" />
                </svg>
              </button>
            )}
            {effectiveViewMode === "tree" &&
              treeFolderPaths.length > 0 &&
              !q && (
                <button
                  type="button"
                  className="w-6 h-6 flex items-center justify-center bg-transparent border-none text-dim hover:text-main hover:bg-tint rounded-[2px] cursor-pointer transition-colors"
                  onClick={toggleAllFolders}
                  aria-label={
                    allFoldersCollapsed
                      ? "Expand all folders"
                      : "Collapse all folders"
                  }
                  title={
                    allFoldersCollapsed
                      ? "Expand all folders"
                      : "Collapse all folders"
                  }
                >
                  {allFoldersCollapsed ? (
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
                  ) : (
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
                  )}
                </button>
              )}
            <button
              type="button"
              className="w-6 h-6 flex items-center justify-center bg-transparent border-none text-muted hover:text-main cursor-pointer rounded-[2px] hover:bg-tint transition-colors"
              onClick={() => studio.openNewGuideModal()}
              title="Create New Guide"
              aria-label="Create New Guide"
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
                <path d="M5 12h14" />
                <path d="M12 5v14" />
              </svg>
            </button>
            <button
              type="button"
              className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main ml-0.5"
              onClick={() => {
                studio.layout.leftPaneOpen = false;
              }}
              title="Collapse Guide Navigator (Ctrl+B)"
            >
              Hide
            </button>
          </div>
        </div>

        <input
          type="text"
          value={guideSearchQuery}
          onChange={(e) => setGuideSearchQuery(e.target.value)}
          placeholder="Filter guides..."
          className="input-field py-1.5 text-xs"
        />

        <div className="flex flex-wrap gap-1 pt-0.5">
          <button
            type="button"
            className={`bg-transparent border-0 border-b-2 rounded-none font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-0.5 cursor-pointer transition-all duration-130 ${
              selectedScope === "all"
                ? "border-b-accent text-main font-semibold bg-selection"
                : "border-b-transparent text-dim hover:text-main hover:border-b-border-focus"
            }`}
            onClick={() => setSelectedScope("all")}
          >
            All
          </button>
          {activeGraph.scopes.map((sc) => (
            <button
              key={sc}
              type="button"
              className={`bg-transparent border-0 border-b-2 rounded-none font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-0.5 cursor-pointer transition-all duration-130 ${
                selectedScope === sc
                  ? "border-b-accent text-main font-semibold bg-selection"
                  : "border-b-transparent text-dim hover:text-main hover:border-b-border-focus"
              }`}
              onClick={() => setSelectedScope(sc)}
            >
              {sc}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`flex-1 overflow-y-auto p-1 flex flex-col gap-px transition-colors ${
          dragOverTarget === ""
            ? "bg-selection/30 ring-1 ring-inset ring-accent/40"
            : ""
        }`}
        onDragOver={(e) => handleTargetDragOver(e, "", false)}
        onDrop={(e) => handleTargetDrop(e, "")}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragOverTarget(null);
            clearHoverExpandTimer();
          }
        }}
      >
        {filteredGuides.length === 0 &&
        !(effectiveViewMode === "tree" && guideTree && guideTree.hasFolders) ? (
          <div className="p-4 text-center flex flex-col items-center gap-2">
            <span className="text-xs text-dim">
              {activeGraph.guides.length === 0
                ? "No guides in this graph yet."
                : "No matching guides."}
            </span>
            {activeGraph.guides.length === 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => studio.openNewGuideModal()}
              >
                + Create First Guide
              </button>
            )}
          </div>
        ) : effectiveViewMode === "tree" && guideTree ? (
          <>
            {guideTree.folders.map((folder) => renderFolderNode(folder, 0))}
            {guideTree.guides.map((g) => renderGuideRow(g))}
            {draggedGuide && draggedGuide.folderPath !== "" && (
              <div
                className={`mt-2 mx-1 px-2 py-1.5 rounded-[3px] border border-dashed text-center text-[11px] transition-colors ${
                  dragOverTarget === ""
                    ? "border-accent text-accent bg-selection/50"
                    : "border-border text-dim"
                }`}
              >
                Drop here to move to workspace root
              </div>
            )}
          </>
        ) : (
          filteredGuides.map((guide) => renderGuideRow(guide))
        )}
      </div>

      {/* Floating Row Context Menu */}
      {rowMenu && (
        <div
          ref={menuRef}
          className="fixed w-40 bg-surface border border-border rounded-[2px] p-1 shadow-[var(--shadow-popover)] z-[9970] flex flex-col gap-0.5"
          style={{ left: `${rowMenu.x}px`, top: `${rowMenu.y}px` }}
        >
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
            onClick={() => {
              const target = rowMenu.guideId;
              setRowMenu(null);
              void studio.selectGuide(target).then(() => {
                if (studio.selectedGuideId === target) {
                  studio.editor.startEditingGuide();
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
              const target = rowMenu.guideId;
              setRowMenu(null);
              studio.openRenameGuideModal(target);
            }}
          >
            Rename…
          </button>
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
            onClick={() => {
              const target = rowMenu.guideId;
              setRowMenu(null);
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
              const target = rowMenu.guideId;
              setRowMenu(null);
              studio.openDeleteGuideModal(target);
            }}
          >
            Delete…
          </button>
        </div>
      )}
    </aside>
  );
});

export default GuideSidebar;
