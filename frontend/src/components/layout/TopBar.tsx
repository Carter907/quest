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

  return (
    <header className="h-10 bg-surface border-b border-border grid grid-cols-[1fr_auto] min-[961px]:grid-cols-[auto_1fr_auto] items-center px-2.5 min-[961px]:px-3.5 gap-1.5 min-[961px]:gap-3 shrink-0">
      {/* Left Cluster: Workspace Breadcrumb + Quick Search + Mode Switch */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="relative" ref={menuWrapRef}>
          <button
            type="button"
            className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-none rounded text-main text-xs cursor-pointer transition-colors duration-100 hover:bg-white/5"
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
            <span className="font-semibold max-w-[130px] min-[961px]:max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.graph
                ? studio.graph.title
                : getDirectoryName(studio.graphDir) || 'No Workspace'}
            </span>
            <span className="text-dim text-[9px]">▾</span>
          </button>

          {showRecentsMenu && (
            <div className="absolute top-8 left-0 w-72 bg-surface border border-border rounded-[5px] p-1 shadow-[0_10px_24px_rgba(0,0,0,0.7)] z-[100]">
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
          className="inline-flex items-center gap-[7px] h-[26px] px-2.5 bg-white/[0.04] border border-white/[0.06] rounded-[5px] text-muted text-[11px] cursor-pointer transition-all duration-100 hover:bg-white/[0.08] hover:border-white/[0.12] hover:text-main"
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
          <span className="hidden min-[561px]:inline text-[11px]">Search</span>
          <kbd className="hidden min-[961px]:inline bg-white/[0.06] border border-white/10 text-dim text-[9px] px-1 py-px rounded-[3px] font-sans">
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
              className={`inline-flex items-center gap-[5px] h-[22px] px-2 border-none rounded-[3px] text-[11px] cursor-pointer transition-all duration-100 ${
                studio.workspaceMode === 'graph'
                  ? 'bg-accent text-dark font-semibold'
                  : 'bg-transparent text-dim font-medium hover:text-main'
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
              className={`inline-flex items-center gap-[5px] h-[22px] px-2 border-none rounded-[3px] text-[11px] cursor-pointer transition-all duration-100 ${
                studio.workspaceMode === 'quizzes'
                  ? 'bg-accent text-dark font-semibold'
                  : 'bg-transparent text-dim font-medium hover:text-main'
              }`}
              onClick={() => studio.setWorkspaceMode('quizzes')}
              title="Standalone Concept Quizzes (quizzes/*.yaml)"
            >
              Quizzes
              {studio.standaloneQuizzes.length > 0 && (
                <span className="text-[9px] font-bold opacity-75 font-mono">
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
                className={`inline-flex items-center gap-[5px] h-[22px] px-2 border-none rounded-[3px] text-[11px] cursor-pointer transition-all duration-100 ${
                  studio.workspaceMode === 'curriculums'
                    ? 'bg-accent text-dark font-semibold'
                    : 'bg-transparent text-dim font-medium hover:text-main'
                }`}
                onClick={() => studio.setWorkspaceMode('curriculums')}
                title="Curriculum Tracks & Study Roadmaps (curriculums/*.yaml)"
              >
                Curriculums
                {studio.curriculums.length > 0 && (
                  <span className="text-[9px] font-bold opacity-75 font-mono">
                    {studio.curriculums.length}
                  </span>
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Center: Active Guide, Quiz, or Curriculum Indicator */}
      <div className="hidden min-[961px]:flex items-center justify-center gap-2 text-xs min-w-0 overflow-hidden">
        {studio.workspaceMode === 'curriculums' ? (
          studio.selectedCurriculum ? (
            <>
              <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.selectedCurriculum.title}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-[3px] bg-white/[0.06] text-muted tracking-[0.4px] shrink-0 font-mono">
                {studio.selectedCurriculum.progress.percent}%
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[11px] text-dim whitespace-nowrap shrink-0">
                {studio.selectedCurriculum.units.length} units
              </span>
            </>
          ) : (
            <span className="text-[11px] text-dim whitespace-nowrap shrink-0">
              Curriculums
            </span>
          )
        ) : studio.workspaceMode === 'quizzes' ? (
          studio.selectedQuiz ? (
            <>
              <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.selectedQuiz.title}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-[3px] bg-white/[0.06] text-muted tracking-[0.4px] shrink-0">
                standalone
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[11px] text-dim whitespace-nowrap shrink-0">
                {studio.selectedQuiz.items.length} questions
              </span>
            </>
          ) : (
            <span className="text-[11px] text-dim whitespace-nowrap shrink-0">
              Standalone Quizzes
            </span>
          )
        ) : (
          studio.selectedGuide && (
            <>
              <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.selectedGuide.id}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-[3px] bg-white/[0.06] text-muted tracking-[0.4px] shrink-0">
                {studio.selectedGuide.scope}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[11px] text-dim whitespace-nowrap shrink-0">
                {studio.selectedGuide.line_count} lines
              </span>
            </>
          )
        )}
      </div>

      {/* Right Cluster: Zoom + Pane Toggles */}
      <div className="flex items-center justify-end h-full gap-2.5">
        <div className="hidden min-[961px]:inline-flex items-center gap-px" title="UI Zoom Level">
          <button
            type="button"
            className="h-6 w-[22px] flex items-center justify-center bg-transparent border-none rounded text-muted text-sm font-medium cursor-pointer transition-all duration-100 p-0 hover:enabled:bg-white/[0.08] hover:enabled:text-main disabled:opacity-25 disabled:cursor-not-allowed"
            disabled={studio.zoomLevel <= 70}
            onClick={() => studio.zoomOut()}
            title="Zoom Out (Ctrl+-)"
          >
            −
          </button>
          <button
            type="button"
            className="h-6 px-1.5 bg-transparent border-none rounded text-muted text-[11px] font-semibold font-mono cursor-pointer min-w-[40px] text-center transition-all duration-100 hover:bg-white/[0.08] hover:text-main"
            onClick={() => studio.resetZoom()}
            title="Reset Zoom to 100% (Ctrl+0)"
          >
            {studio.zoomLevel}%
          </button>
          <button
            type="button"
            className="h-6 w-[22px] flex items-center justify-center bg-transparent border-none rounded text-muted text-sm font-medium cursor-pointer transition-all duration-100 p-0 hover:enabled:bg-white/[0.08] hover:enabled:text-main disabled:opacity-25 disabled:cursor-not-allowed"
            disabled={studio.zoomLevel >= 200}
            onClick={() => studio.zoomIn()}
            title="Zoom In (Ctrl++)"
          >
            +
          </button>
        </div>

        {studio.graph && !(studio.workspaceMode === 'quizzes' && studio.quizStage === 'running') && (
          <>
            <div className="hidden min-[961px]:block w-px h-3.5 bg-white/10" />

            <div className="flex items-stretch h-full gap-1">
              {studio.workspaceMode === 'curriculums' ? (
                <>
                  <button
                    type="button"
                    className={`h-full px-2.5 bg-transparent border-0 border-b-2 text-[11.5px] font-semibold cursor-pointer flex items-center transition-all duration-100 relative top-px whitespace-nowrap hover:text-main hover:bg-white/[0.03] ${
                      studio.curriculumSidebarOpen
                        ? 'text-main border-b-accent'
                        : 'text-dim border-b-transparent'
                    }`}
                    onClick={() => studio.toggleCurriculumSidebar()}
                    title="Toggle Curriculums Sidebar (Ctrl+B)"
                  >
                    Curriculums
                  </button>
                  <button
                    type="button"
                    className={`h-full px-2.5 bg-transparent border-0 border-b-2 text-[11.5px] font-semibold cursor-pointer flex items-center transition-all duration-100 relative top-px whitespace-nowrap hover:text-main hover:bg-white/[0.03] ${
                      studio.curriculumInspectorOpen
                        ? 'text-main border-b-accent'
                        : 'text-dim border-b-transparent'
                    }`}
                    onClick={() => studio.toggleCurriculumInspector()}
                    title="Toggle Curriculum Overview, Resources & Sign-Off Inspector"
                  >
                    Inspector
                  </button>
                </>
              ) : studio.workspaceMode === 'quizzes' ? (
                <button
                  type="button"
                  className={`h-full px-2.5 bg-transparent border-0 border-b-2 text-[11.5px] font-semibold cursor-pointer flex items-center transition-all duration-100 relative top-px whitespace-nowrap hover:text-main hover:bg-white/[0.03] ${
                    studio.quizSidebarOpen
                      ? 'text-main border-b-accent'
                      : 'text-dim border-b-transparent'
                  }`}
                  onClick={() => studio.toggleQuizSidebar()}
                  title="Toggle Quiz List Sidebar (Ctrl+B)"
                >
                  Quiz List
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={`h-full px-2.5 bg-transparent border-0 border-b-2 text-[11.5px] font-semibold cursor-pointer flex items-center transition-all duration-100 relative top-px whitespace-nowrap hover:text-main hover:bg-white/[0.03] ${
                      studio.leftPaneOpen
                        ? 'text-main border-b-accent'
                        : 'text-dim border-b-transparent'
                    }`}
                    onClick={() => studio.toggleLeftPane()}
                    title="Toggle Left Guide Navigator (Ctrl+B)"
                  >
                    Guides
                  </button>
                  <button
                    type="button"
                    className={`h-full px-2.5 bg-transparent border-0 border-b-2 text-[11.5px] font-semibold cursor-pointer flex items-center transition-all duration-100 relative top-px whitespace-nowrap hover:text-main hover:bg-white/[0.03] ${
                      studio.rightPaneOpen
                        ? 'text-main border-b-accent'
                        : 'text-dim border-b-transparent'
                    }`}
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
