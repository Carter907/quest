import { Fragment, useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import type { curriculum } from '../../../wailsjs/go/models';
import { getAncestorFolderPaths } from '../../stores/quizTree';
import {
  buildCurriculumTree,
  filterCurriculums,
  type CurriculumFolderNode
} from '../../stores/curriculumTree';

interface TrackMenuState {
  curriculumId: string;
  x: number;
  y: number;
}

const CurriculumSidebar = observer(function CurriculumSidebar() {
  const selectedId = studio.curriculum.selectedCurriculumId;
  const selectedDetail = studio.curriculum.selectedCurriculum;
  const isEditing = studio.curriculum.isEditing;
  const draft = studio.curriculum.draft;
  const selectedUnitId = isEditing
    ? studio.curriculum.activeDraftUnit?.id || ''
    : studio.curriculum.selectedCurriculumUnit?.id || '';
  const tracks = studio.curriculum.curriculums;

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [trackMenu, setTrackMenu] = useState<TrackMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!trackMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setTrackMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTrackMenu(null);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [trackMenu]);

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

  function openMenuAt(curriculumId: string, x: number, y: number) {
    const clampedX = Math.min(x, window.innerWidth - 190);
    const clampedY = Math.min(y, window.innerHeight - 220);
    setTrackMenu({ curriculumId, x: Math.max(8, clampedX), y: Math.max(8, clampedY) });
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
                <div className="flex items-center gap-1 shrink-0">
                  {folder.totalItems > 0 && (
                    <span
                      className={`text-[10px] font-mono px-1 rounded-[2px] bg-card border leading-[1.35] ${
                        pct === 100
                          ? 'text-status-success border-status-success/35'
                          : 'text-dim border-border'
                      }`}
                    >
                      {pct}%
                    </span>
                  )}
                  <span className="text-[10px] text-dim font-mono px-1 rounded-[2px] bg-card border border-border leading-[1.35]">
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
          const isComplete = track.progress?.total > 0 && pct === 100;
          const editingThisTrack = isSelected && isEditing && draft && draft.id === track.id;
          const activeUnits =
            isSelected && !editingThisTrack && selectedDetail && selectedDetail.id === track.id
              ? selectedDetail.units
              : [];

          return (
            <div key={track.id} className="flex flex-col">
              <div
                className={`group flex justify-between items-center gap-1 w-full border rounded pr-1 transition-colors duration-75 ${
                  isSelected
                    ? 'bg-selection border-accent/35'
                    : 'bg-transparent border-transparent hover:bg-card-hover'
                }`}
                style={{ paddingLeft: `${8 + depth * 12}px` }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openMenuAt(track.id, e.clientX, e.clientY);
                }}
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
                      {editingThisTrack ? draft.title || track.title : track.title}
                    </span>
                    {track.timeline && (
                      <span className="text-[10px] text-dim whitespace-nowrap overflow-hidden text-ellipsis">
                        {track.timeline}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className={`text-[10px] font-mono px-1 rounded-[2px] bg-card border leading-[1.35] ${
                        isComplete
                          ? 'text-status-success border-status-success/35'
                          : 'text-dim border-border'
                      }`}
                      title={`${track.progress?.completed || 0}/${track.progress?.total || 0} completed`}
                    >
                      {pct}%
                    </span>
                    <span className="text-[10px] text-dim font-mono">
                      {editingThisTrack ? draft.units.length : track.unit_count}u
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 bg-transparent border-none text-dim hover:text-main px-1 py-0.5 rounded text-xs cursor-pointer shrink-0 transition-opacity"
                  title="Curriculum actions"
                  aria-label={`Actions for ${track.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    openMenuAt(track.id, rect.right - 160, rect.bottom + 4);
                  }}
                >
                  ⋯
                </button>
              </div>

              {/* Edit Mode Unit List */}
              {editingThisTrack && (
                <div
                  className="flex flex-col gap-0.5 mt-0.5 mb-1.5 border-l border-accent/40"
                  style={{ marginLeft: `${14 + depth * 12}px`, paddingLeft: '6px' }}
                >
                  {draft.units.map((unit, uIdx) => {
                    const isUnitSelected = unit.id === selectedUnitId;
                    return (
                      <div
                        key={unit.id}
                        className={`group/u flex items-center justify-between gap-1 border-l-2 py-0.5 pl-1.5 pr-1 transition-colors ${
                          isUnitSelected
                            ? 'bg-selection border-l-accent text-main'
                            : 'bg-transparent border-l-transparent text-muted hover:bg-tint hover:text-main'
                        }`}
                      >
                        <button
                          type="button"
                          className="flex items-center gap-1.5 flex-1 min-w-0 text-left bg-transparent border-none p-0 py-0.5 cursor-pointer text-inherit"
                          onClick={() => studio.curriculum.selectCurriculumUnit(unit.id)}
                        >
                          <span className="text-[10px] font-mono shrink-0 w-3.5 text-center text-dim">
                            {uIdx + 1}.
                          </span>
                          <span
                            className={`text-[11.5px] whitespace-nowrap overflow-hidden text-ellipsis ${
                              isUnitSelected ? 'font-semibold text-main' : 'font-normal'
                            }`}
                          >
                            {unit.title || '(Untitled unit)'}
                          </span>
                        </button>
                        <div className="flex items-center gap-px opacity-0 group-hover/u:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-main text-[10px] px-0.5 cursor-pointer disabled:opacity-30"
                            disabled={uIdx === 0}
                            onClick={() => studio.curriculum.moveUnit(unit.id, -1)}
                            title="Move unit up"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-main text-[10px] px-0.5 cursor-pointer disabled:opacity-30"
                            disabled={uIdx === draft.units.length - 1}
                            onClick={() => studio.curriculum.moveUnit(unit.id, 1)}
                            title="Move unit down"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-status-error text-[10px] px-0.5 cursor-pointer"
                            onClick={() => studio.curriculum.removeUnit(unit.id)}
                            title="Delete unit"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className="mt-0.5 text-left text-[11px] font-medium text-accent bg-transparent border border-dashed border-border hover:border-accent/60 rounded px-2 py-1 cursor-pointer transition-colors"
                    onClick={() => studio.curriculum.addUnit()}
                  >
                    + Add Unit
                  </button>
                </div>
              )}

              {/* Study Mode Unit List */}
              {activeUnits.length > 0 && (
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
        <div className="flex justify-between items-center">
          <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
            Curriculums ({filteredTracks.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="bg-card border border-border text-main text-[11px] font-medium cursor-pointer px-1.5 py-0.5 rounded-[2px] hover:border-border-focus hover:bg-card-hover"
              onClick={() => studio.curriculum.openNewCurriculumModal()}
              title="Create a new curriculum"
            >
              + New
            </button>
            {hasFolders && !isSearching && (
              <button
                type="button"
                className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
                onClick={toggleAllFolders}
              >
                {allFoldersExpanded ? 'Collapse' : 'Expand'}
              </button>
            )}
            <button
              type="button"
              className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
              onClick={() => {
                studio.layout.curriculumSidebarOpen = false;
              }}
              title="Hide Curriculums Sidebar (Ctrl+B)"
            >
              Hide
            </button>
          </div>
        </div>

        {tracks.length > 3 && (
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter curriculums, folders, or tags..."
            className="input-field py-1.5 text-xs"
          />
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-1 flex flex-col gap-px">
        {filteredTracks.length === 0 ? (
          <div className="px-2.5 py-5 text-center text-xs text-dim flex flex-col items-center gap-2.5">
            <span>
              {tracks.length === 0
                ? 'No curriculums in this workspace yet.'
                : 'No curriculums match your filter.'}
            </span>
            {tracks.length === 0 && (
              <button
                type="button"
                className="btn btn-primary text-xs"
                onClick={() => studio.curriculum.openNewCurriculumModal()}
              >
                + New Curriculum
              </button>
            )}
          </div>
        ) : (
          renderBranch(visibleTree.folders, visibleTree.curriculums, 0)
        )}
      </div>

      {trackMenu && (
        <div
          ref={menuRef}
          style={{ left: trackMenu.x, top: trackMenu.y }}
          className="fixed z-[9975] w-44 bg-surface border border-border rounded-[2px] p-1 shadow-[var(--shadow-popover)] flex flex-col"
        >
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 text-xs text-main hover:bg-card-hover cursor-pointer"
            onClick={() => {
              const id = trackMenu.curriculumId;
              setTrackMenu(null);
              void studio.curriculum.selectCurriculum(id).then(() => {
                studio.curriculum.startEditing();
              });
            }}
          >
            Edit Curriculum
          </button>
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 text-xs text-main hover:bg-card-hover cursor-pointer"
            onClick={() => {
              const id = trackMenu.curriculumId;
              setTrackMenu(null);
              studio.curriculum.openLifecycleModal('rename', id);
            }}
          >
            Rename...
          </button>
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 text-xs text-main hover:bg-card-hover cursor-pointer"
            onClick={() => {
              const id = trackMenu.curriculumId;
              setTrackMenu(null);
              studio.curriculum.openLifecycleModal('move', id);
            }}
          >
            Move to Folder...
          </button>
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 text-xs text-main hover:bg-card-hover cursor-pointer"
            onClick={() => {
              const id = trackMenu.curriculumId;
              setTrackMenu(null);
              studio.curriculum.openLifecycleModal('duplicate', id);
            }}
          >
            Duplicate...
          </button>
          <div className="h-px bg-border my-1" />
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 text-xs text-muted hover:bg-card-hover hover:text-main cursor-pointer"
            onClick={() => {
              const id = trackMenu.curriculumId;
              setTrackMenu(null);
              studio.curriculum.openLifecycleModal('reset', id);
            }}
          >
            Reset Progress...
          </button>
          <button
            type="button"
            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 text-xs text-status-error hover:bg-status-error/10 cursor-pointer"
            onClick={() => {
              const id = trackMenu.curriculumId;
              setTrackMenu(null);
              studio.curriculum.openLifecycleModal('delete', id);
            }}
          >
            Delete...
          </button>
        </div>
      )}
    </aside>
  );
});

export default CurriculumSidebar;
