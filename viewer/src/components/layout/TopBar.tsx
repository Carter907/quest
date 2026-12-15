import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';

function paneToggleClass(active: boolean): string {
  return `h-7 px-2 min-[961px]:px-2.5 rounded-[4px] border text-[11px] min-[961px]:text-xs font-medium cursor-pointer flex items-center transition-all duration-100 whitespace-nowrap ${
    active
      ? 'bg-selection border-accent/40 text-main font-semibold'
      : 'bg-transparent border-transparent text-muted hover:text-main hover:bg-tint'
  }`;
}

const TopBar = observer(function TopBar() {
  const [showProgressMenu, setShowProgressMenu] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showProgressMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setShowProgressMenu(false);
        setConfirmReset(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showProgressMenu]);

  function toggleProgressMenu() {
    setShowProgressMenu((prev) => !prev);
    setConfirmReset(false);
  }

  function handleExport() {
    studio.exportProgressFile();
    setShowProgressMenu(false);
  }

  function triggerImport() {
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const text = await file.text();
    studio.importProgressText(text);
    setShowProgressMenu(false);
  }

  function handleResetClick() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    studio.resetAllProgress();
    setConfirmReset(false);
    setShowProgressMenu(false);
  }

  return (
    <header className="h-11 bg-surface border-b border-border grid grid-cols-[1fr_auto] min-[961px]:grid-cols-[auto_1fr_auto] items-center px-2.5 min-[961px]:px-3.5 gap-1.5 min-[961px]:gap-3 shrink-0">
      {/* Left Cluster: Graph Title + Progress Menu + Quick Search + Mode Switch */}
      <div className="flex items-center gap-1.5 min-[961px]:gap-2 min-w-0">
        <div className="relative" ref={menuWrapRef}>
          <button
            type="button"
            className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-none rounded text-main text-xs cursor-pointer transition-colors duration-100 hover:bg-tint"
            onClick={toggleProgressMenu}
            title="Graph Info & Study Progress Backup"
          >
            <svg className="text-muted shrink-0" width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d="M2 2.5A1.5 1.5 0 013.5 1h9A1.5 1.5 0 0114 2.5v11a.5.5 0 01-.77.42L8 10.6l-5.23 3.32A.5.5 0 012 13.5v-11z" />
            </svg>
            <span className="font-semibold max-w-[110px] min-[961px]:max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis">
              {studio.graph ? studio.graph.title : 'Quest'}
            </span>
            <span className="text-dim text-[9px]">▾</span>
          </button>

          {showProgressMenu && (
            <div className="absolute top-8 left-0 w-60 bg-surface border border-border rounded-[5px] p-1 shadow-[var(--shadow-popover)] z-[100]">
              {studio.graph?.description && (
                <>
                  <div className="text-[11px] text-muted px-2 py-1.5 leading-[1.4]">
                    {studio.graph.description}
                  </div>
                  <div className="h-px bg-border my-1" />
                </>
              )}
              <div className="text-[10px] font-bold uppercase tracking-[0.5px] text-muted px-2 py-1">
                Local Study Progress
              </div>
              <button
                type="button"
                className="w-full flex items-center justify-between bg-transparent border-none text-main text-xs font-medium px-2 py-1.5 rounded-[3px] cursor-pointer text-left hover:bg-card-hover"
                onClick={handleExport}
              >
                <span>Export Progress JSON...</span>
              </button>
              <button
                type="button"
                className="w-full flex items-center justify-between bg-transparent border-none text-main text-xs font-medium px-2 py-1.5 rounded-[3px] cursor-pointer text-left hover:bg-card-hover"
                onClick={triggerImport}
              >
                <span>Import Progress JSON...</span>
              </button>
              <button
                type="button"
                className="w-full flex items-center justify-between bg-transparent border-none text-main text-xs font-medium px-2 py-1.5 rounded-[3px] cursor-pointer text-left hover:bg-card-hover"
                onClick={() => {
                  void studio.copyCurrentLink();
                  setShowProgressMenu(false);
                }}
              >
                <span>Copy Current Link</span>
              </button>
              <div className="h-px bg-border my-1" />
              <button
                type="button"
                className="w-full flex items-center justify-between bg-transparent border-none text-status-error text-xs font-medium px-2 py-1.5 rounded-[3px] cursor-pointer text-left hover:bg-card-hover"
                onClick={handleResetClick}
              >
                <span>{confirmReset ? 'Click again to confirm reset' : 'Reset Local Progress'}</span>
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileSelected}
          />
        </div>

        <button
          type="button"
          className="inline-flex items-center gap-1.5 h-7 px-2 bg-transparent border-none rounded text-muted text-xs cursor-pointer transition-colors duration-100 hover:bg-tint hover:text-main"
          onClick={() => {
            studio.showCommandPalette = true;
          }}
          title="Search Guides & Commands (Ctrl+P)"
        >
          <svg className="text-dim" width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" />
          </svg>
          <span className="hidden min-[561px]:inline text-xs">Search</span>
          <kbd className="hidden min-[961px]:inline bg-tint-strong border border-tint-border text-dim text-[10px] px-1 py-px rounded-[3px] font-sans">
            Ctrl+P
          </kbd>
        </button>

        {studio.graph && (
          <div className="inline-flex items-center bg-primary border border-border rounded p-0.5 gap-0.5" role="tablist" aria-label="Workspace Mode">
            <button
              type="button"
              role="tab"
              aria-selected={studio.workspaceMode === 'graph'}
              className={`inline-flex items-center gap-[5px] h-[24px] min-[961px]:h-[26px] px-2 min-[961px]:px-2.5 border-none rounded-[3px] text-[11px] min-[961px]:text-xs cursor-pointer transition-all duration-100 ${
                studio.workspaceMode === 'graph'
                  ? 'bg-accent text-dark font-semibold'
                  : 'bg-transparent text-muted font-medium hover:text-main'
              }`}
              onClick={() => studio.setWorkspaceMode('graph')}
              title="Knowledge Graph & Line-Anchored Practice"
            >
              Graph
            </button>
            {studio.standaloneQuizzes.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={studio.workspaceMode === 'quizzes'}
                className={`inline-flex items-center gap-[5px] h-[24px] min-[961px]:h-[26px] px-2 min-[961px]:px-2.5 border-none rounded-[3px] text-[11px] min-[961px]:text-xs cursor-pointer transition-all duration-100 ${
                  studio.workspaceMode === 'quizzes'
                    ? 'bg-accent text-dark font-semibold'
                    : 'bg-transparent text-muted font-medium hover:text-main'
                }`}
                onClick={() => studio.setWorkspaceMode('quizzes')}
                title="Standalone Concept Quizzes"
              >
                Quizzes
                <span className="text-[10px] font-bold opacity-80 font-mono">
                  {studio.standaloneQuizzes.length}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Center: Active Guide or Quiz Indicator */}
      <div className="hidden min-[961px]:flex items-center justify-center gap-2 text-xs min-w-0 overflow-hidden">
        {studio.workspaceMode === 'quizzes' ? (
          studio.selectedQuiz ? (
            <>
              <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.selectedQuiz.title}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-[3px] bg-tint-strong text-muted tracking-[0.4px] shrink-0">
                quiz
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-xs text-dim whitespace-nowrap shrink-0">
                {studio.selectedQuiz.items.length} questions
              </span>
            </>
          ) : (
            <span className="text-xs text-dim whitespace-nowrap shrink-0">Standalone Quizzes</span>
          )
        ) : (
          studio.selectedGuide && (
            <>
              <span className="font-semibold text-main tracking-[-0.1px] whitespace-nowrap overflow-hidden text-ellipsis">
                {studio.selectedGuide.id}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-[3px] bg-tint-strong text-muted tracking-[0.4px] shrink-0">
                {studio.selectedGuide.scope}
              </span>
              <span className="text-border text-[9px] shrink-0">•</span>
              <span className="text-xs text-dim whitespace-nowrap shrink-0">
                {studio.selectedGuide.line_count} lines
              </span>
            </>
          )
        )}
      </div>

      {/* Right Cluster: Theme + Zoom + Reader/Map + Pane Toggles */}
      <div className="flex items-center justify-end h-full gap-1.5 min-[961px]:gap-2">
        <button
          type="button"
          className="h-7 w-7 flex items-center justify-center bg-transparent border-none rounded text-muted cursor-pointer transition-all duration-100 hover:bg-tint-hover hover:text-main shrink-0"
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

        <div className="hidden min-[961px]:inline-flex items-center gap-px" title="UI Zoom Level">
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
            <div className="hidden min-[961px]:block w-px h-4 bg-border" />

            <div className="flex items-center gap-1">
              {studio.workspaceMode === 'quizzes' ? (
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
                    className="inline-flex items-center self-center bg-primary border border-border rounded p-0.5 gap-0.5 mr-0.5 min-[961px]:mr-1"
                    role="tablist"
                    aria-label="Graph Center View"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={studio.graphCenterView === 'reader'}
                      className={`h-[24px] min-[961px]:h-[26px] px-1.5 min-[961px]:px-2.5 border-none rounded-[3px] text-[11px] min-[961px]:text-xs cursor-pointer transition-all duration-100 ${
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
                      className={`h-[24px] min-[961px]:h-[26px] px-1.5 min-[961px]:px-2.5 border-none rounded-[3px] text-[11px] min-[961px]:text-xs cursor-pointer transition-all duration-100 ${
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
                    title="Toggle Guide Navigator (Ctrl+B)"
                  >
                    Guides
                  </button>
                  <button
                    type="button"
                    aria-pressed={studio.rightPaneOpen}
                    className={paneToggleClass(studio.rightPaneOpen)}
                    onClick={() => studio.toggleRightPane()}
                    title="Toggle Inspector & Practice Panel"
                  >
                    Practice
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
