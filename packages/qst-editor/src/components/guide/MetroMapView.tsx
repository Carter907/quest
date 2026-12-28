import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import BaseMetroMapView from '@qst/ui/components/guide/MetroMapView';
import { useStudio } from '../useStudio';
import MetroEdgePopover from './MetroEdgePopover';

const MetroMapView = observer(function MetroMapView() {
  const studio = useStudio();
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

  const keyboardBlocked = Boolean(
    studio.showNewGraphModal ||
      studio.showSettingsModal ||
      studio.showHealthDrawer ||
      studio.showNewGuideModal ||
      studio.lifecycleModal ||
      studio.editor.pendingUnsavedGuard ||
      contextMenu ||
      edgePopover
  );

  return (
    <BaseMetroMapView
      keyboardBlocked={keyboardBlocked}
      hintText="Arrows walk • Right-click station for actions"
      toolbarActions={
        <button
          type="button"
          className="btn btn-secondary btn-sm h-[26px]"
          onClick={() => studio.openNewGuideModal()}
          title="Create New Guide"
        >
          + New
        </button>
      }
      emptySlot={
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
      }
      onStationContextMenu={(guideId, e) => {
        e.preventDefault();
        e.stopPropagation();
        setEdgePopover(null);
        const x = Math.min(e.clientX, Math.max(8, window.innerWidth - 178));
        const y = Math.min(e.clientY, Math.max(8, window.innerHeight - 183));
        setContextMenu({ guideId, x, y });
      }}
      overlaySlot={
        <>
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

          {edgePopover && (
            <MetroEdgePopover
              guideId={edgePopover.guideId}
              x={edgePopover.x}
              y={edgePopover.y}
              onClose={() => setEdgePopover(null)}
            />
          )}
        </>
      }
    />
  );
});

export default MetroMapView;
