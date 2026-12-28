import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import BaseTopBar from '@qst/ui/components/layout/TopBar';
import { studio } from '../../state';
import { getDirectoryName } from '@qst/editor/stores/types';

const TopBar = observer(function TopBar() {
  const [showRecentsMenu, setShowRecentsMenu] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showRecentsMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setShowRecentsMenu(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showRecentsMenu]);

  async function selectRecent(path: string) {
    setShowRecentsMenu(false);
    await studio.handleLoadGraph(path);
  }

  async function pickFolder() {
    setShowRecentsMenu(false);
    await studio.handleNativeFolderPick();
  }

  const recentsMenu = (
    <div className="relative" ref={menuWrapRef}>
      <button
        type="button"
        className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-0 border-b border-transparent rounded-none text-main text-xs cursor-pointer transition-colors duration-130 hover:bg-tint hover:border-border-focus"
        onClick={() => setShowRecentsMenu((prev) => !prev)}
        title="Switch or Open Knowledge Graph Workspace"
      >
        <svg
          className="text-muted shrink-0"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M1.75 2.5h3.69l1.5 1.5h7.31c.41 0 .75.34.75.75v7.5a.75.75 0 01-.75.75H1.75a.75.75 0 01-.75-.75V3.25c0-.41.34-.75.75-.75zm0 1.5v7.5h12.5v-6H6.56l-1.5-1.5H1.75z" />
        </svg>
        <span className="font-semibold max-w-[130px] lg:max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis">
          {studio.graph
            ? studio.graph.title
            : getDirectoryName(studio.graphDir) || 'No Workspace'}
        </span>
        <span className="text-dim text-[9px]">▾</span>
      </button>

      {showRecentsMenu && (
        <div className="absolute top-8 left-0 w-72 bg-surface border border-border rounded-[2px] p-1 shadow-[var(--shadow-popover)] z-[100]">
          <button
            type="button"
            className="w-full flex justify-between items-center bg-transparent border-none px-2.5 py-[7px] rounded-none text-main text-[11px] font-semibold cursor-pointer hover:bg-card-hover"
            onClick={() => void pickFolder()}
          >
            <span>Open Directory...</span>
            <kbd className="bg-card border border-border rounded-[2px] px-1 py-px text-[9px] text-dim font-mono">
              Ctrl+O
            </kbd>
          </button>
          <button
            type="button"
            className="w-full flex justify-between items-center bg-transparent border-none px-2.5 py-[7px] rounded-none text-main text-[11px] font-semibold cursor-pointer hover:bg-card-hover"
            onClick={() => {
              setShowRecentsMenu(false);
              studio.openNewGraphModal();
            }}
          >
            <span>New Knowledge Graph...</span>
          </button>
          {studio.graph && (
            <button
              type="button"
              className="w-full flex justify-between items-center bg-transparent border-none px-2.5 py-[7px] rounded-none text-muted text-[11px] font-medium cursor-pointer hover:bg-card-hover hover:text-main"
              onClick={() => {
                setShowRecentsMenu(false);
                studio.openSettingsModal('manifest');
              }}
            >
              <span>Graph Settings &amp; Tours...</span>
            </button>
          )}
          <div className="h-px bg-border my-1" />
          <div className="text-[9px] font-mono font-semibold uppercase text-dim px-2.5 pt-1 pb-0.5 tracking-[0.08em]">
            Recent Workspaces
          </div>
          {studio.recentGraphs.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-dim italic">No recent workspaces</div>
          ) : (
            <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
              {studio.recentGraphs.map((rPath) => {
                const isActive = rPath === studio.graphDir;
                return (
                  <button
                    key={rPath}
                    type="button"
                    className={`w-full flex flex-col items-start gap-0.5 border-0 border-l-2 px-2.5 py-1.5 rounded-none text-left cursor-pointer transition-colors duration-100 ${
                      isActive
                        ? 'bg-selection border-l-accent text-main'
                        : 'bg-transparent border-l-transparent text-muted hover:bg-card-hover hover:text-main'
                    }`}
                    onClick={() => void selectRecent(rPath)}
                    title={rPath}
                  >
                    <span className="text-[11px] font-semibold text-main whitespace-nowrap overflow-hidden text-ellipsis w-full">
                      {getDirectoryName(rPath)}
                    </span>
                    <span className="text-[9px] font-mono text-dim whitespace-nowrap overflow-hidden text-ellipsis w-full">
                      {rPath}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <BaseTopBar
      leftMenuSlot={recentsMenu}
      showEmptyTabs
      rightPaneToggleLabel="Inspector"
      rightPaneToggleTitle="Toggle Right Inspector & Authoring Panel"
    />
  );
});

export default TopBar;
