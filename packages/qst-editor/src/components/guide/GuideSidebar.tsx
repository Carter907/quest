import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { observer } from 'mobx-react-lite';
import BaseGuideSidebar from '@qst/ui/components/guide/GuideSidebar';
import type { graph } from '@qst/ui/models';
import type { GuideFolderNode } from '@qst/ui/stores/guideTree';
import { normalizeFolderPath } from '@qst/ui/stores/quizTree';
import { useStudio } from '../useStudio';
import {
  formatGuideIssueTooltip,
  getFolderIssueSummary,
  getGuideIssueMap
} from '../../stores/graphHelpers';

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
  const studio = useStudio();
  const [rowMenu, setRowMenu] = useState<RowMenuState | null>(null);
  const [draggedGuide, setDraggedGuide] = useState<DraggedGuideState | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const hoverExpandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverExpandPathRef = useRef<string | null>(null);

  const activeGraph = studio.graph;
  const viewMode = studio.layout.guideSidebarViewMode;
  const collapsedFolders = studio.layout.guideSidebarCollapsedFolders;
  const workspaceHasFolders =
    studio.guideFolders.length > 0 ||
    (activeGraph?.guides || []).some((g) => Boolean(g.folder_path));
  const effectiveViewMode = workspaceHasFolders ? viewMode : 'flat';

  const issueMap = useMemo(
    () => getGuideIssueMap(studio.validationResult as any),
    [studio.validationResult]
  );

  useEffect(() => {
    return () => {
      if (hoverExpandTimerRef.current) clearTimeout(hoverExpandTimerRef.current);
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
      if (e.key === 'Escape') setRowMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [rowMenu]);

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
      const next = new Set(studio.layout.guideSidebarCollapsedFolders);
      next.delete(folderPath);
      studio.layout.setGuideSidebarCollapsedFolders(Array.from(next));
      hoverExpandTimerRef.current = null;
      hoverExpandPathRef.current = null;
    }, 500);
  }

  function expandFolderWithAncestors(folderPath: string) {
    const next = new Set(studio.layout.guideSidebarCollapsedFolders);
    const parts = folderPath.split('/');
    let cur = '';
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      next.delete(cur);
    }
    studio.layout.setGuideSidebarCollapsedFolders(Array.from(next));
  }

  function clearDragState() {
    clearHoverExpandTimer();
    setDraggedGuide(null);
    setDragOverTarget(null);
  }

  function handleGuideDragStart(e: DragEvent<HTMLDivElement>, guide: graph.GuideSummaryDTO) {
    if (effectiveViewMode !== 'tree') return;
    const currentFolder = normalizeFolderPath(guide.folder_path);
    setRowMenu(null);
    setDraggedGuide({ id: guide.id, folderPath: currentFolder });
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', guide.id);
  }

  function handleTargetDragOver(
    e: DragEvent<HTMLElement>,
    targetFolder: string,
    autoExpand = false
  ) {
    if (!draggedGuide || effectiveViewMode !== 'tree') return;
    e.stopPropagation();
    if (draggedGuide.folderPath === targetFolder) {
      if (dragOverTarget !== null) setDragOverTarget(null);
      clearHoverExpandTimer();
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverTarget !== targetFolder) setDragOverTarget(targetFolder);
    if (autoExpand && targetFolder) {
      scheduleHoverExpand(targetFolder);
    } else {
      clearHoverExpandTimer();
    }
  }

  function handleTargetDrop(e: DragEvent<HTMLElement>, targetFolder: string) {
    if (!draggedGuide || effectiveViewMode !== 'tree') return;
    e.preventDefault();
    e.stopPropagation();
    const moving = draggedGuide;
    clearDragState();
    if (moving.folderPath === targetFolder) return;

    const performMove = async () => {
      try {
        const res = await studio.moveGuide(moving.id, targetFolder);
        if (!res.saved) {
          const firstErr = (res.validation?.issues || []).find((iss) => iss.severity === 'error');
          studio.layout.showToast(`Could not move "${moving.id}"`, {
            detail: firstErr?.message || 'Move failed',
            tone: 'error'
          });
          return;
        }
        if (targetFolder) expandFolderWithAncestors(targetFolder);
      } catch (err: any) {
        studio.layout.showToast(`Could not move "${moving.id}"`, {
          detail: String(err?.message || err || 'Move failed'),
          tone: 'error'
        });
      }
    };

    if (studio.editor.isGuideDraftDirty && studio.editor.guideDraft?.guideId === moving.id) {
      void studio.editor.runWithUnsavedGuard(`move "${moving.id}"`, performMove);
    } else {
      void performMove();
    }
  }

  function openMenuAt(guideId: string, clientX: number, clientY: number) {
    const x = Math.min(clientX, Math.max(8, window.innerWidth - 168));
    const y = Math.min(clientY, Math.max(8, window.innerHeight - 148));
    setRowMenu({ guideId, x, y });
  }

  return (
    <BaseGuideSidebar
      extraFolders={studio.guideFolders}
      headerActions={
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
      }
      listContainerProps={{
        className:
          dragOverTarget === '' ? 'bg-selection/30 ring-1 ring-inset ring-accent/40' : '',
        onDragOver: (e) => handleTargetDragOver(e, '', false),
        onDrop: (e) => handleTargetDrop(e, ''),
        onDragLeave: (e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragOverTarget(null);
            clearHoverExpandTimer();
          }
        }
      }}
      getRowDraggable={(mode) => mode === 'tree'}
      getRowClassName={(g) => (draggedGuide?.id === g.id ? 'opacity-50' : '')}
      onRowDragStart={handleGuideDragStart}
      onRowDragEnd={clearDragState}
      onRowDragOver={(e, g) => handleTargetDragOver(e, normalizeFolderPath(g.folder_path), false)}
      onRowDrop={(e, g) => handleTargetDrop(e, normalizeFolderPath(g.folder_path))}
      onRowContextMenu={(e, g) => {
        e.preventDefault();
        openMenuAt(g.id, e.clientX, e.clientY);
      }}
      getRowHasError={(g) => (issueMap.get(g.id)?.errors || 0) > 0}
      getRowTitle={(g) => {
        const issues = issueMap.get(g.id);
        return issues && issues.errors > 0
          ? formatGuideIssueTooltip({ ...issues, warnings: 0, warningMessages: [] })
          : undefined;
      }}
      renderRowScope={(g) => {
        const anyG = g as any;
        if (anyG.parse_error) {
          return (
            <span
              className="text-[10px] text-status-error uppercase font-semibold shrink-0 group-hover:hidden"
              title={anyG.parse_error}
            >
              invalid
            </span>
          );
        }
        if (g.scope) {
          return (
            <span className="text-[10px] text-dim uppercase font-semibold shrink-0 group-hover:hidden">
              {g.scope}
            </span>
          );
        }
        return (
          <span
            className="text-[10px] text-status-warn uppercase font-semibold shrink-0 group-hover:hidden"
            title={
              anyG.has_frontmatter === false
                ? 'Missing YAML frontmatter'
                : 'Missing frontmatter scope'
            }
          >
            no scope
          </span>
        );
      }}
      renderRowActions={(g) => (
        <button
          type="button"
          className={`bg-transparent border-none text-dim hover:text-main px-1.5 py-1 text-xs leading-none shrink-0 cursor-pointer transition-opacity ${
            rowMenu?.guideId === g.id ? 'opacity-100 text-main' : 'hidden group-hover:inline-flex'
          }`}
          onClick={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            openMenuAt(g.id, rect.right, rect.bottom + 2);
          }}
          title="Guide actions"
          aria-label={`Actions for ${g.id}`}
        >
          ⋯
        </button>
      )}
      getFolderClassName={(node: GuideFolderNode) =>
        dragOverTarget === node.path
          ? 'bg-selection ring-1 ring-inset ring-accent/60'
          : 'bg-card/50 hover:bg-card-hover'
      }
      onFolderDragOver={(e, node) => handleTargetDragOver(e, node.path, true)}
      onFolderDrop={(e, node) => handleTargetDrop(e, node.path)}
      getFolderHasError={(node, isCollapsed) => {
        if (!isCollapsed) return false;
        return getFolderIssueSummary(node, issueMap).errors > 0;
      }}
      getFolderTooltip={(node, isCollapsed) => {
        if (!isCollapsed) return undefined;
        const folderIssues = getFolderIssueSummary(node, issueMap);
        return folderIssues.errors > 0
          ? `${folderIssues.errors} error${folderIssues.errors === 1 ? '' : 's'} in ${folderIssues.errorGuides} guide${folderIssues.errorGuides === 1 ? '' : 's'}`
          : undefined;
      }}
      renderFolderActions={(node) => (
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
      )}
      emptySlot={
        activeGraph?.guides.length === 0 ? (
          <div className="p-4 text-center flex flex-col items-center gap-2">
            <span className="text-xs text-dim">No guides in this graph yet.</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => studio.openNewGuideModal()}
            >
              + Create First Guide
            </button>
          </div>
        ) : undefined
      }
      rootDropSlot={
        draggedGuide && draggedGuide.folderPath !== '' ? (
          <div
            className={`mt-2 mx-1 px-2 py-1.5 rounded-[3px] border border-dashed text-center text-[11px] transition-colors ${
              dragOverTarget === ''
                ? 'border-accent text-accent bg-selection/50'
                : 'border-border text-dim'
            }`}
          >
            Drop here to move to workspace root
          </div>
        ) : null
      }
      overlaySlot={
        rowMenu ? (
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
        ) : null
      }
    />
  );
});

export default GuideSidebar;
