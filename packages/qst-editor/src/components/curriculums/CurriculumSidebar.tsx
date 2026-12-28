import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import BaseCurriculumSidebar from '@qst/ui/components/curriculums/CurriculumSidebar';
import { useStudio } from '../useStudio';

interface TrackMenuState {
  curriculumId: string;
  x: number;
  y: number;
}

const CurriculumSidebar = observer(function CurriculumSidebar() {
  const studio = useStudio();
  const [trackMenu, setTrackMenu] = useState<TrackMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedId = studio.curriculum.selectedCurriculumId;
  const isEditing = studio.curriculum.isEditing;
  const draft = studio.curriculum.draft;
  const selectedUnitId = isEditing
    ? studio.curriculum.activeDraftUnit?.id || ''
    : studio.curriculum.selectedCurriculumUnit?.id || '';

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

  function openMenuAt(curriculumId: string, x: number, y: number) {
    const clampedX = Math.min(x, window.innerWidth - 190);
    const clampedY = Math.min(y, window.innerHeight - 220);
    setTrackMenu({ curriculumId, x: Math.max(8, clampedX), y: Math.max(8, clampedY) });
  }

  return (
    <BaseCurriculumSidebar
      headerActions={
        <button
          type="button"
          className="w-6 h-6 flex items-center justify-center bg-transparent border-none text-muted hover:text-main cursor-pointer rounded-[2px] hover:bg-tint transition-colors"
          onClick={() => studio.curriculum.openNewCurriculumModal()}
          title="New Curriculum"
          aria-label="New Curriculum"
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
      getTrackTitleOverride={(track) =>
        track.id === selectedId && isEditing && draft && draft.id === track.id
          ? draft.title || track.title
          : undefined
      }
      getTrackUnitCountOverride={(track) =>
        track.id === selectedId && isEditing && draft && draft.id === track.id
          ? draft.units.length
          : undefined
      }
      onTrackContextMenu={(e, track) => {
        e.preventDefault();
        openMenuAt(track.id, e.clientX, e.clientY);
      }}
      renderTrackActions={(track) => (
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
      )}
      renderTrackUnitsOverride={(track, depth) => {
        if (!(track.id === selectedId && isEditing && draft && draft.id === track.id)) {
          return undefined;
        }
        return (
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
        );
      }}
      emptySlot={
        studio.curriculum.curriculums.length === 0 ? (
          <div className="p-4 text-center flex flex-col items-center gap-2">
            <span className="text-xs text-dim">No curriculums yet.</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => studio.curriculum.openNewCurriculumModal()}
            >
              + Create First Curriculum
            </button>
          </div>
        ) : undefined
      }
      overlaySlot={
        trackMenu ? (
          <div
            ref={menuRef}
            className="fixed z-50 min-w-[168px] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-drawer)] py-1 text-xs"
            style={{ left: `${trackMenu.x}px`, top: `${trackMenu.y}px` }}
          >
            <button
              type="button"
              className="w-full text-left px-3 py-1.5 bg-transparent border-none text-main hover:bg-card-hover cursor-pointer"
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
              className="w-full text-left px-3 py-1.5 bg-transparent border-none text-main hover:bg-card-hover cursor-pointer"
              onClick={() => {
                const id = trackMenu.curriculumId;
                setTrackMenu(null);
                studio.curriculum.openLifecycleModal('rename', id);
              }}
            >
              Rename…
            </button>
            <button
              type="button"
              className="w-full text-left px-3 py-1.5 bg-transparent border-none text-main hover:bg-card-hover cursor-pointer"
              onClick={() => {
                const id = trackMenu.curriculumId;
                setTrackMenu(null);
                studio.curriculum.openLifecycleModal('move', id);
              }}
            >
              Move to Folder…
            </button>
            <button
              type="button"
              className="w-full text-left px-3 py-1.5 bg-transparent border-none text-main hover:bg-card-hover cursor-pointer"
              onClick={() => {
                const id = trackMenu.curriculumId;
                setTrackMenu(null);
                studio.curriculum.openLifecycleModal('duplicate', id);
              }}
            >
              Duplicate…
            </button>
            <div className="my-1 border-t border-border-subtle" />
            <button
              type="button"
              className="w-full text-left px-3 py-1.5 bg-transparent border-none text-muted hover:text-main hover:bg-card-hover cursor-pointer"
              onClick={() => {
                const id = trackMenu.curriculumId;
                setTrackMenu(null);
                studio.curriculum.openLifecycleModal('reset', id);
              }}
            >
              Reset Progress…
            </button>
            <button
              type="button"
              className="w-full text-left px-3 py-1.5 bg-transparent border-none text-danger hover:bg-card-hover cursor-pointer"
              onClick={() => {
                const id = trackMenu.curriculumId;
                setTrackMenu(null);
                studio.curriculum.openLifecycleModal('delete', id);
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

export default CurriculumSidebar;
