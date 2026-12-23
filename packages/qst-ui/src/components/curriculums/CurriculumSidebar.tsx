import { Fragment, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import type { curriculum } from '../../models';
import { getAncestorFolderPaths } from '../../stores/quizTree';
import {
  buildCurriculumTree,
  filterCurriculums,
  type CurriculumFolderNode
} from '../../stores/curriculumTree';

export interface CurriculumSidebarProps {
  headerActions?: ReactNode;
  renderTrackActions?: (track: curriculum.CurriculumSummaryDTO) => ReactNode;
  getTrackTitleOverride?: (track: curriculum.CurriculumSummaryDTO) => string | undefined;
  getTrackUnitCountOverride?: (track: curriculum.CurriculumSummaryDTO) => number | undefined;
  renderTrackUnitsOverride?: (
    track: curriculum.CurriculumSummaryDTO,
    depth: number
  ) => ReactNode | undefined;
  onTrackContextMenu?: (
    e: MouseEvent<HTMLDivElement>,
    track: curriculum.CurriculumSummaryDTO
  ) => void;
  emptySlot?: ReactNode;
  overlaySlot?: ReactNode;
}

const CurriculumSidebar = observer(function CurriculumSidebar(
  props: CurriculumSidebarProps
) {
  const studio = useQstStore();
  const selectedId = studio.curriculum.selectedCurriculumId;
  const selectedDetail = studio.curriculum.selectedCurriculum;
  const selectedUnitId = studio.curriculum.selectedCurriculumUnit?.id || '';
  const tracks = studio.curriculum.curriculums;

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!selectedId || tracks.length === 0) return;
    const selected = tracks.find((t) => t.id === selectedId);
    if (!selected?.folder_path) return;
    const ancestors = getAncestorFolderPaths(selected.folder_path);
    if (ancestors.length === 0) return;
    setExpandedFolders((current) => {
      const needsUpdate = ancestors.some((p) => !current[p]);
      if (!needsUpdate) return current;
      const next = { ...current };
      for (const p of ancestors) next[p] = true;
      return next;
    });
  }, [selectedId, tracks]);

  if (!studio.graph) return null;

  const isSearching = searchQuery.trim().length > 0;
  const fullTree = buildCurriculumTree(tracks);
  const filteredTracks = filterCurriculums(tracks, searchQuery);
  const visibleTree = isSearching ? buildCurriculumTree(filteredTracks) : fullTree;
  const hasFolders = fullTree.allFolderPaths.length > 0;
  const allFoldersExpanded =
    hasFolders && fullTree.allFolderPaths.every((p) => Boolean(expandedFolders[p]));

  function toggleFolder(path: string) {
    if (isSearching) return;
    setExpandedFolders((prev) => {
      const next = { ...prev };
      if (next[path]) delete next[path];
      else next[path] = true;
      return next;
    });
  }

  function toggleAllFolders() {
    if (allFoldersExpanded) {
      setExpandedFolders({});
    } else {
      const next: Record<string, boolean> = {};
      for (const p of fullTree.allFolderPaths) next[p] = true;
      setExpandedFolders(next);
    }
  }

  function renderBranch(
    folders: CurriculumFolderNode[],
    trackList: curriculum.CurriculumSummaryDTO[],
    depth: number
  ) {
    return (
      <>
        {folders.map((folder) => {
          const expanded = isSearching || Boolean(expandedFolders[folder.path]);
          const pct =
            folder.totalItems > 0
              ? Math.round((folder.completedItems / folder.totalItems) * 100)
              : 0;
          return (
            <Fragment key={folder.path}>
              <button
                type="button"
                className="group flex justify-between items-center gap-1.5 w-full text-left bg-transparent border border-transparent rounded py-[5px] pr-2 cursor-pointer transition-colors duration-75 text-inherit hover:bg-card-hover"
                style={{ paddingLeft: `${6 + depth * 12}px` }}
                onClick={() => toggleFolder(folder.path)}
                aria-expanded={expanded}
                title={folder.path}
              >
                <div className="flex items-center gap-[5px] min-w-0">
                  <span className="text-[10px] w-2.5 text-center text-dim shrink-0" aria-hidden="true">
                    {expanded ? '▾' : '▸'}
                  </span>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap overflow-hidden text-ellipsis group-hover:text-main ${
                      expanded ? 'text-main' : 'text-muted'
                    }`}
                  >
                    {folder.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {folder.totalItems > 0 && (
                    <span
                      className={`text-[10px] font-mono leading-[1.35] ${
                        pct === 100 ? 'text-status-success font-medium' : 'text-dim'
                      }`}
                    >
                      {pct}%
                    </span>
                  )}
                  <span className="text-[10px] text-dim font-mono leading-[1.35]">
                    {folder.trackCount}
                  </span>
                </div>
              </button>
              {expanded && renderBranch(folder.folders, folder.curriculums, depth + 1)}
            </Fragment>
          );
        })}

        {trackList.map((track) => {
          const isSelected = track.id === selectedId;
          const pct = track.progress?.percent || 0;
          const hasProgress = Boolean(track.progress && track.progress.total > 0);
          const isComplete = hasProgress && pct === 100;
          const activeUnits =
            isSelected && selectedDetail && selectedDetail.id === track.id
              ? selectedDetail.units
              : [];
          const customUnits = props.renderTrackUnitsOverride?.(track, depth);
          const displayTitle = props.getTrackTitleOverride?.(track) ?? track.title;
          const displayUnitCount = props.getTrackUnitCountOverride?.(track) ?? track.unit_count;

          return (
            <div key={track.id} className="flex flex-col">
              <div
                className={`group flex justify-between items-center gap-1 w-full border rounded pr-1 transition-colors duration-75 ${
                  isSelected
                    ? 'bg-selection border-accent/35'
                    : 'bg-transparent border-transparent hover:bg-card-hover'
                }`}
                style={{ paddingLeft: `${8 + depth * 12}px` }}
                onContextMenu={(e) => props.onTrackContextMenu?.(e, track)}
              >
                <button
                  type="button"
                  className="flex justify-between items-center gap-1.5 flex-1 min-w-0 text-left bg-transparent border-none py-1.5 pr-1 cursor-pointer text-inherit"
                  onClick={() => void studio.curriculum.selectCurriculum(track.id)}
                  title={track.subtitle ? `${track.title} — ${track.subtitle}` : track.title}
                >
                  <div className="flex flex-col min-w-0">
                    <span
                      className={`text-xs whitespace-nowrap overflow-hidden text-ellipsis ${
                        isSelected ? 'font-semibold text-accent' : 'font-medium text-main'
                      }`}
                    >
                      {displayTitle}
                    </span>
                    {track.timeline && (
                      <span className="text-[10px] text-dim whitespace-nowrap overflow-hidden text-ellipsis">
                        {track.timeline}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {hasProgress && (
                      <span
                        className={`text-[10px] font-mono leading-[1.35] ${
                          isComplete ? 'text-status-success font-medium' : 'text-dim'
                        }`}
                        title={`${track.progress?.completed || 0}/${track.progress?.total || 0} completed`}
                      >
                        {pct}%
                      </span>
                    )}
                    <span className="text-[10px] text-dim font-mono">
                      {displayUnitCount}u
                    </span>
                  </div>
                </button>
                {props.renderTrackActions?.(track)}
              </div>

              {/* Study Mode or Custom Unit List */}
              {customUnits !== undefined ? (
                customUnits
              ) : activeUnits.length > 0 && (
                <div
                  className="flex flex-col gap-px mt-0.5 mb-1 border-l border-border-subtle"
                  style={{ marginLeft: `${14 + depth * 12}px`, paddingLeft: '6px' }}
                >
                  {activeUnits.map((unit, uIdx) => {
                    const isUnitSelected = unit.id === selectedUnitId;
                    const up = unit.progress;
                    const unitComplete = up.total > 0 && up.percent === 100;
                    return (
                      <button
                        key={unit.id}
                        type="button"
                        className={`flex justify-between items-center gap-1.5 w-full text-left border-0 border-l-2 rounded-none py-1 px-1.5 cursor-pointer transition-colors duration-100 text-inherit ${
                          isUnitSelected
                            ? 'bg-selection border-l-accent text-main'
                            : 'bg-transparent border-l-transparent text-muted hover:bg-tint hover:text-main'
                        }`}
                        onClick={() => studio.curriculum.selectCurriculumUnit(unit.id)}
                        title={`${unit.title} (${up.completed}/${up.total})`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-[10px] font-mono shrink-0 w-3.5 text-center ${
                              unitComplete ? 'text-status-success' : 'text-dim'
                            }`}
                          >
                            {unitComplete ? '✓' : `${uIdx + 1}.`}
                          </span>
                          <span
                            className={`text-[11.5px] whitespace-nowrap overflow-hidden text-ellipsis ${
                              isUnitSelected ? 'font-semibold text-main' : 'font-normal'
                            }`}
                          >
                            {unit.title}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            unitComplete
                              ? 'text-status-success'
                              : isUnitSelected
                                ? 'text-muted'
                                : 'text-dim'
                          }`}
                        >
                          {up.percent}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </>
    );
  }

  return (
    <aside className="bg-surface border-r border-border flex flex-col overflow-hidden h-full">
      <div className="px-2.5 py-2 border-b border-border flex flex-col gap-1.5">
        <div className="flex justify-between items-center gap-1">
          <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
            Curriculums ({filteredTracks.length})
          </span>
          <div className="flex items-center gap-0.5">
            {hasFolders && !isSearching && (
              <button
                type="button"
                className="w-6 h-6 flex items-center justify-center bg-transparent border-none text-dim hover:text-main hover:bg-tint rounded-[2px] cursor-pointer transition-colors"
                onClick={toggleAllFolders}
                aria-label={allFoldersExpanded ? 'Collapse all folders' : 'Expand all folders'}
                title={allFoldersExpanded ? 'Collapse all folders' : 'Expand all folders'}
              >
                {allFoldersExpanded ? (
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
                    <path d="m7 15 5 5 5-5" />
                    <path d="m7 9 5-5 5 5" />
                  </svg>
                )}
              </button>
            )}
            {props.headerActions}
            <button
              type="button"
              className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main ml-0.5"
              onClick={() => {
                studio.layout.curriculumSidebarOpen = false;
              }}
              title="Collapse Curriculums Sidebar (Ctrl+B)"
            >
              Hide
            </button>
          </div>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter curriculums..."
          className="input-field py-1.5 text-xs"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-1 flex flex-col gap-px">
        {filteredTracks.length === 0 ? (
          props.emptySlot ?? (
            <div className="p-4 text-center text-xs text-dim">
              {tracks.length === 0
                ? 'No curriculums in this graph.'
                : 'No matching curriculums.'}
            </div>
          )
        ) : (
          renderBranch(visibleTree.folders, visibleTree.curriculums, 0)
        )}
      </div>

      {props.overlaySlot}
    </aside>
  );
});

export default CurriculumSidebar;
