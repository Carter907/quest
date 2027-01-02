import type { DragEvent, MouseEvent, ReactNode } from 'react';
import { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import { buildGuideTree, type GuideFolderNode } from '../../stores/guideTree';
import type { graph } from '../../models';

export interface GuideSidebarProps {
  headerActions?: ReactNode;
  extraFolders?: string[];
  emptySlot?: ReactNode;
  rootDropSlot?: ReactNode;
  overlaySlot?: ReactNode;
  listContainerProps?: {
    className?: string;
    onDragOver?: (e: DragEvent<HTMLDivElement>) => void;
    onDrop?: (e: DragEvent<HTMLDivElement>) => void;
    onDragLeave?: (e: DragEvent<HTMLDivElement>) => void;
  };
  getRowClassName?: (guide: graph.GuideSummaryDTO) => string;
  getRowDraggable?: (effectiveViewMode: 'flat' | 'tree') => boolean;
  onRowDragStart?: (e: DragEvent<HTMLDivElement>, guide: graph.GuideSummaryDTO) => void;
  onRowDragEnd?: () => void;
  onRowDragOver?: (e: DragEvent<HTMLDivElement>, guide: graph.GuideSummaryDTO) => void;
  onRowDrop?: (e: DragEvent<HTMLDivElement>, guide: graph.GuideSummaryDTO) => void;
  onRowContextMenu?: (e: MouseEvent<HTMLDivElement>, guide: graph.GuideSummaryDTO) => void;
  getRowTitle?: (guide: graph.GuideSummaryDTO) => string | undefined;
  getRowHasError?: (guide: graph.GuideSummaryDTO) => boolean;
  renderRowScope?: (guide: graph.GuideSummaryDTO) => ReactNode;
  renderRowActions?: (guide: graph.GuideSummaryDTO) => ReactNode;
  getFolderClassName?: (node: GuideFolderNode) => string;
  onFolderDragOver?: (e: DragEvent<HTMLDivElement>, node: GuideFolderNode) => void;
  onFolderDrop?: (e: DragEvent<HTMLDivElement>, node: GuideFolderNode) => void;
  /** Names a folder in the list. Defaults to its name on disk. */
  getFolderName?: (node: GuideFolderNode) => string;
  getFolderTooltip?: (node: GuideFolderNode, isCollapsed: boolean) => string | undefined;
  getFolderHasError?: (node: GuideFolderNode, isCollapsed: boolean) => boolean;
  renderFolderActions?: (node: GuideFolderNode) => ReactNode;
}

const GuideSidebar = observer(function GuideSidebar(props: GuideSidebarProps) {
  const studio = useQstStore();
  const [selectedScope, setSelectedScope] = useState<string>('all');
  const [guideSearchQuery, setGuideSearchQuery] = useState<string>('');

  const activeGraph = studio.graph;
  const viewMode = studio.layout.guideSidebarViewMode;
  const collapsedFolders = studio.layout.guideSidebarCollapsedFolders;
  const extraFolders = props.extraFolders || [];

  const workspaceHasFolders = useMemo(
    () =>
      extraFolders.length > 0 ||
      (activeGraph?.guides || []).some((g) => Boolean(g.folder_path)),
    [extraFolders.length, activeGraph?.guides]
  );

  // If bundle/workspace has no nested folders, fall back to flat view
  const effectiveViewMode = workspaceHasFolders ? viewMode : 'flat';

  const q = guideSearchQuery.trim().toLowerCase();
  const isFiltering = Boolean(q) || selectedScope !== 'all';

  const filteredGuides: graph.GuideSummaryDTO[] = useMemo(() => {
    if (!activeGraph) return [];
    return activeGraph.guides.filter((g) => {
      const matchesScope = selectedScope === 'all' || g.scope === selectedScope;
      const matchesQuery =
        !q ||
        g.id.toLowerCase().includes(q) ||
        g.scope.toLowerCase().includes(q) ||
        (g.folder_path || '').toLowerCase().includes(q);
      return matchesScope && matchesQuery;
    });
  }, [activeGraph, selectedScope, q]);

  const guideTree = useMemo(
    () =>
      effectiveViewMode === 'tree'
        ? buildGuideTree(filteredGuides, isFiltering ? [] : extraFolders)
        : null,
    [effectiveViewMode, filteredGuides, isFiltering, extraFolders]
  );

  const treeFolderPaths = guideTree?.allFolderPaths || [];
  const allFoldersCollapsed =
    treeFolderPaths.length > 0 &&
    treeFolderPaths.every((path) => collapsedFolders.has(path));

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

  function renderGuideRow(guide: graph.GuideSummaryDTO) {
    const stats = getGuidePracticeStats(guide.id);
    const isSelected = guide.id === studio.selectedGuideId;
    const isMastered = stats.attempted > 0 && stats.correct === stats.attempted;
    const hasError = props.getRowHasError?.(guide) || false;
    const rowTitle = props.getRowTitle
      ? props.getRowTitle(guide)
      : guide.folder_path
        ? `${guide.folder_path}/${guide.id}`
        : guide.id;

    return (
      <div
        key={guide.id}
        draggable={props.getRowDraggable?.(effectiveViewMode) ?? false}
        onDragStart={(e) => props.onRowDragStart?.(e, guide)}
        onDragEnd={() => props.onRowDragEnd?.()}
        onDragOver={(e) => props.onRowDragOver?.(e, guide)}
        onDrop={(e) => props.onRowDrop?.(e, guide)}
        onContextMenu={(e) => props.onRowContextMenu?.(e, guide)}
        className={`group relative flex items-center w-full border-0 border-l-2 rounded-none transition-colors duration-100 ${
          isSelected
            ? 'bg-selection border-l-accent'
            : 'bg-transparent border-l-transparent hover:bg-tint'
        } ${props.getRowClassName?.(guide) || ''}`}
      >
        <button
          type="button"
          className="flex-1 min-w-0 flex justify-between items-center text-left bg-transparent border-none px-2 py-1.5 cursor-pointer"
          onClick={() => void studio.selectGuide(guide.id)}
          title={rowTitle}
        >
          <span className="flex items-center gap-1.5 min-w-0 mr-1.5">
            <span
              className={`text-xs leading-snug break-words min-w-0 ${
                isSelected ? 'font-semibold text-main' : 'font-medium text-main'
              } ${
                hasError
                  ? 'underline decoration-dotted decoration-status-error/75 underline-offset-[3px]'
                  : ''
              }`}
            >
              {guide.id}
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {stats.attempted > 0 && (
              <span
                className={`text-[10px] font-mono leading-[1.35] ${
                  isMastered ? 'text-status-success font-medium' : 'text-dim'
                }`}
                title={`${stats.correct}/${stats.attempted} questions mastered`}
              >
                {stats.correct}/{stats.attempted}
              </span>
            )}
            {props.renderRowScope ? (
              props.renderRowScope(guide)
            ) : (
              <span className="text-[10px] text-dim uppercase font-semibold shrink-0">
                {guide.scope}
              </span>
            )}
          </div>
        </button>

        {props.renderRowActions?.(guide)}
      </div>
    );
  }

  function renderFolderNode(node: GuideFolderNode, depth = 0) {
    const isCollapsed = !q && collapsedFolders.has(node.path);
    const folderHasError = props.getFolderHasError?.(node, isCollapsed) || false;
    const folderTooltip = props.getFolderTooltip?.(node, isCollapsed) ?? node.path;

    return (
      <div
        key={node.path}
        className={`flex flex-col gap-px ${depth === 0 ? 'mt-1 first:mt-0' : 'mt-0.5'}`}
      >
        <div
          onDragOver={(e) => props.onFolderDragOver?.(e, node)}
          onDrop={(e) => props.onFolderDrop?.(e, node)}
          className={`group flex items-center justify-between gap-1 rounded-[3px] px-1.5 py-1 transition-colors ${
            props.getFolderClassName?.(node) || 'bg-card/50 hover:bg-card-hover'
          }`}
        >
          <button
            type="button"
            className="flex-1 min-w-0 flex items-center gap-1.5 bg-transparent border-none p-0 text-left cursor-pointer"
            onClick={() => toggleFolder(node.path)}
            aria-expanded={!isCollapsed}
            title={folderTooltip}
          >
            <span className="text-[10px] text-dim w-3 text-center shrink-0" aria-hidden="true">
              {isCollapsed ? '▸' : '▾'}
            </span>
            <span
              className={`text-[11px] font-semibold text-muted truncate ${
                folderHasError
                  ? 'underline decoration-dotted decoration-status-error/75 underline-offset-[3px]'
                  : ''
              }`}
            >
              {props.getFolderName?.(node) ?? node.name}
            </span>
            <span className="text-[10px] font-mono text-dim shrink-0">
              {node.guideCount}
            </span>
          </button>
          {props.renderFolderActions?.(node)}
        </div>

        {!isCollapsed && (
          <div className="ml-[11px] pl-2 border-l border-border-subtle flex flex-col gap-px mb-0.5">
            {node.folders.map((child) => renderFolderNode(child, depth + 1))}
            {node.guides.map((guide) => renderGuideRow(guide))}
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
                  effectiveViewMode === 'tree'
                    ? 'bg-selection text-main'
                    : 'bg-transparent text-dim hover:text-main hover:bg-tint'
                }`}
                onClick={() =>
                  studio.layout.setGuideSidebarViewMode(
                    viewMode === 'flat' ? 'tree' : 'flat'
                  )
                }
                aria-pressed={effectiveViewMode === 'tree'}
                aria-label={
                  effectiveViewMode === 'tree'
                    ? 'Switch to flat list'
                    : 'Group by folder'
                }
                title={
                  effectiveViewMode === 'tree'
                    ? 'Switch to flat list'
                    : 'Group by folder'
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
            {effectiveViewMode === 'tree' && treeFolderPaths.length > 0 && !q && (
              <button
                type="button"
                className="w-6 h-6 flex items-center justify-center bg-transparent border-none text-dim hover:text-main hover:bg-tint rounded-[2px] cursor-pointer transition-colors"
                onClick={toggleAllFolders}
                aria-label={
                  allFoldersCollapsed
                    ? 'Expand all folders'
                    : 'Collapse all folders'
                }
                title={
                  allFoldersCollapsed
                    ? 'Expand all folders'
                    : 'Collapse all folders'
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
            {props.headerActions}
            <button
              type="button"
              className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main ml-0.5"
              onClick={() => {
                studio.layout.setLeftPaneOpen(false);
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
              selectedScope === 'all'
                ? 'border-b-accent text-main font-semibold bg-selection'
                : 'border-b-transparent text-dim hover:text-main hover:border-b-border-focus'
            }`}
            onClick={() => setSelectedScope('all')}
          >
            All
          </button>
          {activeGraph.scopes.map((sc) => (
            <button
              key={sc}
              type="button"
              className={`bg-transparent border-0 border-b-2 rounded-none font-mono text-[10px] uppercase tracking-[0.04em] px-1.5 py-0.5 cursor-pointer transition-all duration-130 ${
                selectedScope === sc
                  ? 'border-b-accent text-main font-semibold bg-selection'
                  : 'border-b-transparent text-dim hover:text-main hover:border-b-border-focus'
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
          props.listContainerProps?.className || ''
        }`}
        onDragOver={props.listContainerProps?.onDragOver}
        onDrop={props.listContainerProps?.onDrop}
        onDragLeave={props.listContainerProps?.onDragLeave}
      >
        {filteredGuides.length === 0 &&
        !(effectiveViewMode === 'tree' && guideTree && guideTree.hasFolders) ? (
          props.emptySlot ?? (
            <div className="p-4 text-center text-xs text-dim">
              {activeGraph.guides.length === 0
                ? 'No guides in this graph yet.'
                : 'No matching guides.'}
            </div>
          )
        ) : effectiveViewMode === 'tree' && guideTree ? (
          <>
            {guideTree.folders.map((folder) => renderFolderNode(folder, 0))}
            {guideTree.guides.map((guide) => renderGuideRow(guide))}
            {props.rootDropSlot}
          </>
        ) : (
          filteredGuides.map((guide) => renderGuideRow(guide))
        )}
      </div>

      {props.overlaySlot}
    </aside>
  );
});

export default GuideSidebar;
