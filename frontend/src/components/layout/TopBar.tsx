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
    `editorial-toggle ${active ? 'is-active' : ''}`;

  return (
    <header className="h-11 bg-surface border-b border-border grid grid-cols-[1fr_auto] lg:grid-cols-[auto_1fr_auto] items-center px-2.5 lg:px-4 gap-2 lg:gap-4 shrink-0">
      {/* Left Cluster: Workspace Breadcrumb + Quick Search + Mode Switch */}
      <div className="flex items-center gap-2.5 min-w-0">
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

          <button
            type="button"
            className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-0 border-b border-border-focus rounded-none text-muted text-xs cursor-pointer transition-all duration-130 hover:bg-tint hover:border-main hover:text-main"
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
            <kbd className="hidden lg:inline text-dim text-[10px] pl-1 font-mono">
              Ctrl+P
            </kbd>
          </button>

        {studio.graph && (
          <div
            className="editorial-tab-group border-b-0 ml-1"
            role="tablist"
            aria-label="Workspace Mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studio.workspaceMode === 'graph'}
              className={`editorial-tab ${studio.workspaceMode === 'graph' ? 'is-active' : ''}`}
              onClick={() => studio.setWorkspaceMode('graph')}
              title="Knowledge Graph & Line-Anchored Questions"
            >
              Graph
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studio.workspaceMode === 'quizzes'}
              className={`editorial-tab ${studio.workspaceMode === 'quizzes' ? 'is-active' : ''}`}
              onClick={() => studio.setWorkspaceMode('quizzes')}
              title="Standalone Concept Quizzes (quizzes/*.yaml)"
            >
              Quizzes
              {studio.quiz.standaloneQuizzes.length > 0 && (
                <span className="text-[10px] font-medium text-dim font-mono">
                  {studio.quiz.standaloneQuizzes.length}
                </span>
              )}
            </button>
            {(studio.curriculum.curriculums.length > 0 ||
              studio.curriculum.curriculumsError ||
              studio.workspaceMode === 'curriculums') && (
              <button
                type="button"
                role="tab"
                aria-selected={studio.workspaceMode === 'curriculums'}
                className={`editorial-tab ${studio.workspaceMode === 'curriculums' ? 'is-active' : ''}`}
                onClick={() => studio.setWorkspaceMode('curriculums')}
                title="Curriculum Tracks & Study Roadmaps (curriculums/*.yaml)"
              >
                Curriculums
                {studio.curriculum.curriculums.length > 0 && (
                  <span className="text-[10px] font-medium text-dim font-mono">
                    {studio.curriculum.curriculums.length}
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
          studio.curriculum.selectedCurriculum ? (
            <>
              <span className="font-serif font-semibold text-[13.5px] text-main tracking-[-0.01em] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.curriculum.selectedCurriculum.title}
              </span>
              <span className="text-[10px] font-medium px-1.5 py-0.5 border-b border-border text-muted shrink-0 font-mono">
                {studio.curriculum.selectedCurriculum.progress.percent}%
              </span>
            </>
          ) : (
            <span className="font-serif italic text-xs text-dim whitespace-nowrap shrink-0">Curriculums</span>
          )
        ) : studio.workspaceMode === 'quizzes' ? (
          studio.quiz.selectedQuiz ? (
            <span className="font-serif font-semibold text-[13.5px] text-main tracking-[-0.01em] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.quiz.selectedQuiz.title}
            </span>
          ) : (
            <span className="font-serif italic text-xs text-dim whitespace-nowrap shrink-0">Standalone Quizzes</span>
          )
        ) : (
          studio.selectedGuide && (
            <span className="font-serif font-semibold text-[13.5px] text-main tracking-[-0.01em] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.selectedGuide.id}
            </span>
          )
        )}
      </div>

      {/* Right Cluster: Theme + Zoom + Pane Toggles */}
      <div className="flex items-center justify-end h-full gap-2">
        <button
          type="button"
          className="h-7 w-7 flex items-center justify-center bg-transparent border-0 border-b border-transparent rounded-none text-muted cursor-pointer transition-all duration-130 hover:bg-tint hover:border-border-focus hover:text-main"
          onClick={() => studio.layout.toggleTheme()}
          title={studio.layout.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={studio.layout.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {studio.layout.theme === 'dark' ? (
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
            className="h-7 w-6 flex items-center justify-center bg-transparent border-0 border-b border-transparent rounded-none text-muted text-sm font-medium cursor-pointer transition-all duration-130 p-0 hover:enabled:bg-tint hover:enabled:border-border-focus hover:enabled:text-main disabled:opacity-25 disabled:cursor-not-allowed"
            disabled={studio.layout.zoomLevel <= 70}
            onClick={() => studio.layout.zoomOut()}
            title="Zoom Out (Ctrl+-)"
          >
            −
          </button>
          <button
            type="button"
            className="h-7 px-1.5 bg-transparent border-0 border-b border-transparent rounded-none text-muted text-[11px] font-medium font-mono cursor-pointer min-w-[44px] text-center transition-all duration-130 hover:bg-tint hover:border-border-focus hover:text-main"
            onClick={() => studio.layout.resetZoom()}
            title="Reset Zoom to 100% (Ctrl+0)"
          >
            {studio.layout.zoomLevel}%
          </button>
          <button
            type="button"
            className="h-7 w-6 flex items-center justify-center bg-transparent border-0 border-b border-transparent rounded-none text-muted text-sm font-medium cursor-pointer transition-all duration-130 p-0 hover:enabled:bg-tint hover:enabled:border-border-focus hover:enabled:text-main disabled:opacity-25 disabled:cursor-not-allowed"
            disabled={studio.layout.zoomLevel >= 200}
            onClick={() => studio.layout.zoomIn()}
            title="Zoom In (Ctrl++)"
          >
            +
          </button>
        </div>

        {studio.graph && !(studio.workspaceMode === 'quizzes' && studio.quiz.quizStage === 'running') && (
          <>
            <div className="hidden lg:block w-px h-4 bg-border" />

            <div className="flex items-center gap-1">
              {studio.workspaceMode === 'curriculums' ? (
                <>
                  <button
                    type="button"
                    aria-pressed={studio.layout.curriculumSidebarOpen}
                    className={paneToggleClass(studio.layout.curriculumSidebarOpen)}
                    onClick={() => studio.layout.toggleCurriculumSidebar()}
                    title="Toggle Curriculums Sidebar (Ctrl+B)"
                  >
                    Curriculums
                  </button>
                  <button
                    type="button"
                    aria-pressed={studio.layout.curriculumInspectorOpen}
                    className={paneToggleClass(studio.layout.curriculumInspectorOpen)}
                    onClick={() => studio.layout.toggleCurriculumInspector()}
                    title="Toggle Curriculum Overview, Resources & Sign-Off Inspector"
                  >
                    Inspector
                  </button>
                </>
              ) : studio.workspaceMode === 'quizzes' ? (
                <button
                  type="button"
                  aria-pressed={studio.layout.quizSidebarOpen}
                  className={paneToggleClass(studio.layout.quizSidebarOpen)}
                  onClick={() => studio.layout.toggleQuizSidebar()}
                  title="Toggle Quiz List Sidebar (Ctrl+B)"
                >
                  Quiz List
                </button>
              ) : (
                <>
                  <div
                    className="editorial-tab-group border-b-0 mr-1"
                    role="tablist"
                    aria-label="Graph Center View"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studio.graphCenterView === 'reader'}
                      className={`editorial-tab ${studio.graphCenterView === 'reader' ? 'is-active' : ''}`}
                      onClick={() => studio.setGraphCenterView('reader')}
                      title="Guide Reader View"
                    >
                      Reader
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studio.graphCenterView === 'map'}
                      className={`editorial-tab ${studio.graphCenterView === 'map' ? 'is-active' : ''}`}
                      onClick={() => studio.setGraphCenterView('map')}
                      title="Interactive 2D Metro Map"
                    >
                      Map
                    </button>
                  </div>
                  <div className="hidden lg:block w-px h-3.5 bg-border mx-0.5" />
                  <button
                    type="button"
                    aria-pressed={studio.layout.leftPaneOpen}
                    className={paneToggleClass(studio.layout.leftPaneOpen)}
                    onClick={() => studio.layout.toggleLeftPane()}
                    title="Toggle Left Guide Navigator (Ctrl+B)"
                  >
                    Guides
                  </button>
                  <button
                    type="button"
                    aria-pressed={studio.layout.rightPaneOpen}
                    className={paneToggleClass(studio.layout.rightPaneOpen)}
                    onClick={() => studio.layout.toggleRightPane()}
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
