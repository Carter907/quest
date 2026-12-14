import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { getDirectoryName } from '../../stores/types';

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

  const paneToggleClass = (active: boolean) =>
    `h-7 px-2.5 rounded text-xs cursor-pointer inline-flex items-center border transition-all duration-100 whitespace-nowrap ${
      active
        ? 'bg-selection border-accent/40 text-main font-semibold'
        : 'bg-transparent border-transparent text-muted font-medium hover:text-main hover:bg-tint-hover'
    }`;

  return (
    <header className="h-11 bg-surface border-b border-border grid grid-cols-[1fr_auto] lg:grid-cols-[auto_1fr_auto] items-center px-2.5 lg:px-3.5 gap-2 lg:gap-3 shrink-0">
      {/* Left Cluster: Workspace Breadcrumb + Quick Search + Mode Switch */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative" ref={menuWrapRef}>
          <button
            type="button"
            className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-none rounded text-main text-xs cursor-pointer transition-colors duration-100 hover:bg-tint-hover"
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
            <div className="absolute top-8 left-0 w-72 bg-surface border border-border rounded-[5px] p-1 shadow-[var(--shadow-popover)] z-[100]">
              <button
                type="button"
                className="w-full flex justify-between items-center bg-transparent border-none px-2.5 py-[7px] rounded-[3px] text-main text-[11px] font-semibold cursor-pointer hover:bg-card-hover"
                onClick={() => void pickFolder()}
              >
                <span>Open Directory...</span>
                <kbd className="bg-card border border-border rounded-[3px] px-1 py-px text-[9px] text-dim font-sans">
                  Ctrl+O
                </kbd>
              </button>
              <div className="h-px bg-border my-1" />
              <div className="text-[9px] font-bold uppercase text-dim px-2.5 pt-1 pb-0.5 tracking-[0.5px]">
                Recent Workspaces
              </div>
              {studio.recentGraphs.length === 0 ? (
                <div className="px-2.5 py-2 text-[11px] text-dim italic">
                  No recent workspaces
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto flex flex-col gap-0.5">
                  {studio.recentGraphs.map((rPath) => {
                    const isActive = rPath === studio.graphDir;
                    return (
                      <button
                        key={rPath}
                        type="button"
                        className={`w-full flex flex-col items-start gap-0.5 border-none px-2.5 py-1.5 rounded-[3px] text-left cursor-pointer transition-colors duration-100 ${
                          isActive
                            ? 'bg-selection text-main'
                            : 'bg-transparent text-muted hover:bg-card-hover hover:text-main'
                        }`}
                        onClick={() => void selectRecent(rPath)}
                        title={rPath}
                      >
                        <span className="text-[11px] font-semibold text-main whitespace-nowrap overflow-hidden text-ellipsis w-full">
                          {getDirectoryName(rPath)}
                        </span>
                        <span className="text-[9px] text-dim whitespace-nowrap overflow-hidden text-ellipsis w-full">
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

          <button
            type="button"
            className="inline-flex items-center gap-[7px] h-7 px-2.5 bg-tint border border-tint-border rounded-[5px] text-muted text-xs cursor-pointer transition-all duration-100 hover:bg-tint-hover hover:border-border-focus hover:text-main"
            onClick={() => {
              studio.showCommandPalette = true;
            }}
            title="Command Palette (Ctrl+P / Ctrl+K)"
          >
            <svg
              className="text-dim"
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" />
            </svg>
            <span className="hidden min-[561px]:inline text-xs">Search</span>
            <kbd className="hidden lg:inline bg-tint-strong border border-tint-border text-dim text-[10px] px-1 py-px rounded-[3px] font-sans">
              Ctrl+P
            </kbd>
          </button>

        {studio.graph && (
          <div
            className="inline-flex items-center bg-primary border border-border rounded p-0.5 gap-0.5"
            role="tablist"
            aria-label="Workspace Mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studio.workspaceMode === 'graph'}
              className={`inline-flex items-center gap-[5px] h-[26px] px-2.5 border-none rounded-[3px] text-xs cursor-pointer transition-all duration-100 ${
                studio.workspaceMode === 'graph'
                  ? 'bg-accent text-dark font-semibold'
                  : 'bg-transparent text-muted font-medium hover:text-main'
              }`}
              onClick={() => studio.setWorkspaceMode('graph')}
              title="Knowledge Graph & Line-Anchored Questions"
            >
              Graph
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studio.workspaceMode === 'quizzes'}
              className={`inline-flex items-center gap-[5px] h-[26px] px-2.5 border-none rounded-[3px] text-xs cursor-pointer transition-all duration-100 ${
                studio.workspaceMode === 'quizzes'
                  ? 'bg-accent text-dark font-semibold'
                  : 'bg-transparent text-muted font-medium hover:text-main'
              }`}
              onClick={() => studio.setWorkspaceMode('quizzes')}
              title="Standalone Concept Quizzes (quizzes/*.yaml)"
            >
              Quizzes
              {studio.standaloneQuizzes.length > 0 && (
                <span className="text-[10px] font-bold opacity-80 font-mono">
                  {studio.standaloneQuizzes.length}
                </span>
              )}
            </button>
            {(studio.curriculums.length > 0 ||
              studio.curriculumsError ||
              studio.workspaceMode === 'curriculums') && (
              <button
                type="button"
                role="tab"
                aria-selected={studio.workspaceMode === 'curriculums'}
                className={`inline-flex items-center gap-[5px] h-[26px] px-2.5 border-none rounded-[3px] text-xs cursor-pointer transition-all duration-100 ${
                  studio.workspaceMode === 'curriculums'
                    ? 'bg-accent text-dark font-semibold'
                    : 'bg-transparent text-muted font-medium hover:text-main'
                }`}
                onClick={() => studio.setWorkspaceMode('curriculums')}
                title="Curriculum Tracks & Study Roadmaps (curriculums/*.yaml)"
              >
                Curriculums
                {studio.curriculums.length > 0 && (
                  <span className="text-[10px] font-bold opacity-80 font-mono">
                    {studio.curriculums.length}
                  </span>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Center: Active Guide, Quiz, or Curriculum Title */}
      <div className="hidden lg:flex items-center justify-center gap-2 text-xs min-w-0 overflow-hidden">
        {studio.workspaceMode === 'curriculums' ? (
          studio.selectedCurriculum ? (
            <>
              <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.selectedCurriculum.title}
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[3px] bg-tint-strong text-muted shrink-0 font-mono">
                {studio.selectedCurriculum.progress.percent}%
              </span>
            </>
          ) : (
            <span className="text-xs text-dim whitespace-nowrap shrink-0">Curriculums</span>
          )
        ) : studio.workspaceMode === 'quizzes' ? (
          studio.selectedQuiz ? (
            <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.selectedQuiz.title}
            </span>
          ) : (
            <span className="text-xs text-dim whitespace-nowrap shrink-0">Standalone Quizzes</span>
          )
        ) : (
          studio.selectedGuide && (
            <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.selectedGuide.id}
            </span>
          )
        )}
      </div>

      {/* Right Cluster: Theme + Zoom + Pane Toggles */}
      <div className="flex items-center justify-end h-full gap-2">
        <button
          type="button"
          className="h-7 w-7 flex items-center justify-center bg-transparent border-none rounded text-muted cursor-pointer transition-all duration-100 hover:bg-tint-hover hover:text-main"
          onClick={() => studio.toggleTheme()}
          title={studio.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={studio.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {studio.theme === 'dark' ? (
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
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2" />
              <path d="M12 20v2" />
              <path d="m4.93 4.93 1.41 1.41" />
              <path d="m17.66 17.66 1.41 1.41" />
              <path d="M2 12h2" />
              <path d="M20 12h2" />
              <path d="m6.34 17.66-1.41 1.41" />
              <path d="m19.07 4.93-1.41 1.41" />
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
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          )}
        </button>

        <div className="hidden lg:inline-flex items-center gap-px" title="UI Zoom Level">
          <button
            type="button"
            className="h-7 w-6 flex items-center justify-center bg-transparent border-none rounded text-muted text-sm font-medium cursor-pointer transition-all duration-100 p-0 hover:enabled:bg-tint-hover hover:enabled:text-main disabled:opacity-25 disabled:cursor-not-allowed"
            disabled={studio.zoomLevel <= 70}
            onClick={() => studio.zoomOut()}
            title="Zoom Out (Ctrl+-)"
          >
            −
          </button>
          <button
            type="button"
            className="h-7 px-1.5 bg-transparent border-none rounded text-muted text-xs font-semibold font-mono cursor-pointer min-w-[44px] text-center transition-all duration-100 hover:bg-tint-hover hover:text-main"
            onClick={() => studio.resetZoom()}
            title="Reset Zoom to 100% (Ctrl+0)"
          >
            {studio.zoomLevel}%
          </button>
          <button
            type="button"
            className="h-7 w-6 flex items-center justify-center bg-transparent border-none rounded text-muted text-sm font-medium cursor-pointer transition-all duration-100 p-0 hover:enabled:bg-tint-hover hover:enabled:text-main disabled:opacity-25 disabled:cursor-not-allowed"
            disabled={studio.zoomLevel >= 200}
            onClick={() => studio.zoomIn()}
            title="Zoom In (Ctrl++)"
          >
            +
          </button>
        </div>

        {studio.graph && !(studio.workspaceMode === 'quizzes' && studio.quizStage === 'running') && (
          <>
            <div className="hidden lg:block w-px h-4 bg-border" />

            <div className="flex items-center gap-1">
              {studio.workspaceMode === 'curriculums' ? (
                <>
                  <button
                    type="button"
                    aria-pressed={studio.curriculumSidebarOpen}
                    className={paneToggleClass(studio.curriculumSidebarOpen)}
                    onClick={() => studio.toggleCurriculumSidebar()}
                    title="Toggle Curriculums Sidebar (Ctrl+B)"
                  >
                    Curriculums
                  </button>
                  <button
                    type="button"
                    aria-pressed={studio.curriculumInspectorOpen}
                    className={paneToggleClass(studio.curriculumInspectorOpen)}
                    onClick={() => studio.toggleCurriculumInspector()}
                    title="Toggle Curriculum Overview, Resources & Sign-Off Inspector"
                  >
                    Inspector
                  </button>
                </>
              ) : studio.workspaceMode === 'quizzes' ? (
                <button
                  type="button"
                  aria-pressed={studio.quizSidebarOpen}
                  className={paneToggleClass(studio.quizSidebarOpen)}
                  onClick={() => studio.toggleQuizSidebar()}
                  title="Toggle Quiz List Sidebar (Ctrl+B)"
                >
                  Quiz List
                </button>
              ) : (
                <>
                  <div
                    className="inline-flex items-center self-center bg-primary border border-border rounded p-0.5 gap-0.5 mr-1"
                    role="tablist"
                    aria-label="Graph Center View"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studio.graphCenterView === 'reader'}
                      className={`h-[26px] px-2.5 border-none rounded-[3px] text-xs cursor-pointer transition-all duration-100 ${
                        studio.graphCenterView === 'reader'
                          ? 'bg-accent text-dark font-semibold'
                          : 'bg-transparent text-muted font-medium hover:text-main'
                      }`}
                      onClick={() => studio.setGraphCenterView('reader')}
                      title="Guide Reader View"
                    >
                      Reader
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studio.graphCenterView === 'map'}
                      className={`h-[26px] px-2.5 border-none rounded-[3px] text-xs cursor-pointer transition-all duration-100 ${
                        studio.graphCenterView === 'map'
                          ? 'bg-accent text-dark font-semibold'
                          : 'bg-transparent text-muted font-medium hover:text-main'
                      }`}
                      onClick={() => studio.setGraphCenterView('map')}
                      title="Interactive 2D Metro Map"
                    >
                      Map
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-pressed={studio.leftPaneOpen}
                    className={paneToggleClass(studio.leftPaneOpen)}
                    onClick={() => studio.toggleLeftPane()}
                    title="Toggle Left Guide Navigator (Ctrl+B)"
                  >
                    Guides
                  </button>
                  <button
                    type="button"
                    aria-pressed={studio.rightPaneOpen}
                    className={paneToggleClass(studio.rightPaneOpen)}
                    onClick={() => studio.toggleRightPane()}
                    title="Toggle Right Inspector & Authoring Panel"
                  >
                    Inspector
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
});

export default TopBar;
