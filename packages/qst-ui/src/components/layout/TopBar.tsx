import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';

export interface TopBarProps {
  leftMenuSlot?: ReactNode;
  showEmptyTabs?: boolean;
  rightPaneToggleLabel?: string;
  rightPaneToggleTitle?: string;
}

const TopBar = observer(function TopBar({
  leftMenuSlot,
  showEmptyTabs = false,
  rightPaneToggleLabel = 'Practice',
  rightPaneToggleTitle = 'Toggle Inspector & Practice Panel'
}: TopBarProps) {
  const studio = useQstStore();

  const paneToggleClass = (active: boolean) =>
    `editorial-toggle ${active ? 'is-active' : ''}`;

  return (
    <header className="h-11 bg-surface border-b border-border grid grid-cols-[1fr_auto] min-[961px]:grid-cols-[auto_1fr_auto] items-center px-2.5 min-[961px]:px-4 gap-2 min-[961px]:gap-4 shrink-0">
      {/* Left Cluster: Workspace/Progress Menu + Quick Search + Mode Switch */}
      <div className="flex items-center gap-2 min-[961px]:gap-2.5 min-w-0">
        {leftMenuSlot ?? (
          <div className="inline-flex items-center gap-[7px] h-7 px-2 text-main text-xs">
            <span className="font-semibold max-w-[110px] min-[961px]:max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.graph ? studio.graph.title : 'Quest'}
            </span>
          </div>
        )}

        <button
          type="button"
          className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-0 border-b border-border-focus rounded-none text-muted text-xs cursor-pointer transition-all duration-130 hover:bg-tint hover:border-main hover:text-main"
          onClick={() => {
            studio.showCommandPalette = true;
          }}
          title="Search Guides & Commands (Ctrl+P)"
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
          <kbd className="hidden min-[961px]:inline text-dim text-[10px] pl-1 font-mono">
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
              title="Knowledge Graph & Line-Anchored Practice"
            >
              Graph
            </button>
            {(showEmptyTabs || studio.quiz.standaloneQuizzes.length > 0) && (
              <button
                type="button"
                role="tab"
                aria-selected={studio.workspaceMode === 'quizzes'}
                className={`editorial-tab ${studio.workspaceMode === 'quizzes' ? 'is-active' : ''}`}
                onClick={() => studio.setWorkspaceMode('quizzes')}
                title="Standalone Concept Quizzes"
              >
                Quizzes
                {studio.quiz.standaloneQuizzes.length > 0 && (
                  <span className="text-[10px] font-medium text-dim font-mono">
                    {studio.quiz.standaloneQuizzes.length}
                  </span>
                )}
              </button>
            )}
            {(showEmptyTabs || studio.curriculum.curriculums.length > 0) && (
              <button
                type="button"
                role="tab"
                aria-selected={studio.workspaceMode === 'curriculums'}
                className={`editorial-tab ${
                  studio.workspaceMode === 'curriculums' ? 'is-active' : ''
                }`}
                onClick={() => studio.setWorkspaceMode('curriculums')}
                title="Curriculum Tracks & Study Roadmaps"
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
      <div className="hidden min-[961px]:flex items-center justify-center gap-2 text-xs min-w-0 overflow-hidden">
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
            <span className="font-serif italic text-xs text-dim whitespace-nowrap shrink-0">
              Curriculums
            </span>
          )
        ) : studio.workspaceMode === 'quizzes' ? (
          studio.quiz.selectedQuiz ? (
            <span className="font-serif font-semibold text-[13.5px] text-main tracking-[-0.01em] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.quiz.selectedQuiz.title}
            </span>
          ) : (
            <span className="font-serif italic text-xs text-dim whitespace-nowrap shrink-0">
              Standalone Quizzes
            </span>
          )
        ) : (
          studio.selectedGuide && (
            <span className="font-serif font-semibold text-[13.5px] text-main tracking-[-0.01em] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.selectedGuide.id}
            </span>
          )
        )}
      </div>

      {/* Right Cluster: Theme + Zoom + Reader/Map + Pane Toggles */}
      <div className="flex items-center justify-end h-full gap-1.5 min-[961px]:gap-2">
        <button
          type="button"
          className="h-7 w-7 flex items-center justify-center bg-transparent border-0 border-b border-transparent rounded-none text-muted cursor-pointer transition-all duration-130 hover:bg-tint hover:border-border-focus hover:text-main shrink-0"
          onClick={() => studio.layout.toggleTheme()}
          title={studio.layout.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={
            studio.layout.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'
          }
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

        <div className="hidden min-[961px]:inline-flex items-center gap-px" title="UI Zoom Level">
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

        {studio.graph &&
          !(studio.workspaceMode === 'quizzes' && studio.quiz.quizStage === 'running') && (
            <>
              <div className="hidden min-[961px]:block w-px h-4 bg-border" />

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
                        aria-selected={studio.layout.graphCenterView === 'reader'}
                        className={`editorial-tab ${
                          studio.layout.graphCenterView === 'reader' ? 'is-active' : ''
                        }`}
                        onClick={() => studio.layout.setGraphCenterView('reader')}
                        title="Guide Reader View"
                      >
                        Reader
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={studio.layout.graphCenterView === 'map'}
                        className={`editorial-tab ${
                          studio.layout.graphCenterView === 'map' ? 'is-active' : ''
                        }`}
                        onClick={() => studio.layout.setGraphCenterView('map')}
                        title="Interactive Nested Blueprint Map"
                      >
                        Map
                      </button>
                    </div>
                    <div className="hidden min-[961px]:block w-px h-3.5 bg-border mx-0.5" />
                    <button
                      type="button"
                      aria-pressed={studio.layout.leftPaneOpen}
                      className={paneToggleClass(studio.layout.leftPaneOpen)}
                      onClick={() => studio.layout.toggleLeftPane()}
                      title="Toggle Guide Navigator (Ctrl+B)"
                    >
                      Guides
                    </button>
                    <button
                      type="button"
                      aria-pressed={studio.layout.rightPaneOpen}
                      className={paneToggleClass(studio.layout.rightPaneOpen)}
                      onClick={() => studio.layout.toggleRightPane()}
                      title={rightPaneToggleTitle}
                    >
                      {rightPaneToggleLabel}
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
