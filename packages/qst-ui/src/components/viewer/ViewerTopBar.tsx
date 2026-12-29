import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useViewer } from './useViewer';
import GraphViewToggle from './GraphViewToggle';
import HelpMenu from './HelpMenu';
import ProgressMenu from './ProgressMenu';
import ViewMenu from './ViewMenu';

const SIDEBAR_LABELS = {
  graph: 'Guide list',
  quizzes: 'Quiz list',
  curriculums: 'Curriculum list'
} as const;

function PanelIcon({ side }: { side: 'left' | 'right' }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d={side === 'left' ? 'M9 4v16' : 'M15 4v16'} />
    </svg>
  );
}

/** The bar measures itself, not the window, so it also adapts when the page is zoomed. */
const ViewerTopBar = observer(function ViewerTopBar({ modeSwitch }: { modeSwitch?: ReactNode }) {
  const studio = useViewer();
  const { layout, welcomeOpen, workspaceMode } = studio;
  const quizRunning = workspaceMode === 'quizzes' && studio.quiz.quizStage === 'running';
  const showPanelButtons = Boolean(studio.graph) && !welcomeOpen && !quizRunning;
  const rightPanel =
    workspaceMode === 'graph'
      ? {
          label: 'Details and practice',
          open: layout.rightPaneOpen,
          toggle: layout.toggleRightPane
        }
      : workspaceMode === 'curriculums'
        ? {
            label: 'Curriculum details',
            open: layout.curriculumInspectorOpen,
            toggle: layout.toggleCurriculumInspector
          }
        : null;

  return (
    <header className="@container relative z-[100] shrink-0 bg-surface border-b border-border">
      <div className="h-11 px-2 flex items-center gap-1">
        {showPanelButtons && (
          <button
            type="button"
            className={`editorial-toggle w-8 shrink-0 ${studio.sidebarOpen ? 'is-active' : ''}`}
            aria-pressed={studio.sidebarOpen}
            aria-label={SIDEBAR_LABELS[workspaceMode]}
            title={`${SIDEBAR_LABELS[workspaceMode]} (Ctrl+B)`}
            onClick={() => studio.toggleSidebar()}
          >
            <PanelIcon side="left" />
          </button>
        )}

        <ProgressMenu />
        {modeSwitch}

        {studio.graph && (
          <div
            className="editorial-tab-group border-b-0 ml-1 hidden @min-[640px]:inline-flex"
            role="tablist"
            aria-label="Workspace mode"
          >
            {studio.availableModes.map(({ mode, label, count }) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={!welcomeOpen && workspaceMode === mode}
                className={`editorial-tab ${
                  !welcomeOpen && workspaceMode === mode ? 'is-active' : ''
                }`}
                onClick={() => studio.setWorkspaceMode(mode)}
              >
                {label}
                {count !== undefined && (
                  <span className="text-[10px] font-medium text-dim font-mono">{count}</span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1" />

        <button
          type="button"
          className="editorial-toggle w-8 shrink-0"
          aria-label="Search guides and commands"
          title="Search guides and commands (Ctrl+P)"
          onClick={() => {
            studio.showCommandPalette = true;
          }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" />
          </svg>
        </button>

        <GraphViewToggle />

        {showPanelButtons && rightPanel && (
          <button
            type="button"
            className={`editorial-toggle w-8 shrink-0 ${rightPanel.open ? 'is-active' : ''}`}
            aria-pressed={rightPanel.open}
            aria-label={rightPanel.label}
            title={rightPanel.label}
            onClick={rightPanel.toggle}
          >
            <PanelIcon side="right" />
          </button>
        )}

        <HelpMenu />
        <ViewMenu />
      </div>
    </header>
  );
});

export default ViewerTopBar;
