import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { studio, type WorkspaceChangeFlags } from './state';
import { getDirectoryName } from './stores/types';
import { PANEL_WIDTH_CONFIGS } from './stores/panelWidths';
import { EventsOn } from '../wailsjs/runtime/runtime.js';
import TopBar from './components/layout/TopBar';
import StatusBar from './components/layout/StatusBar';
import CommandPalette from './components/layout/CommandPalette';
import PanelResizeHandle from './components/layout/PanelResizeHandle';
import GuideSidebar from './components/guide/GuideSidebar';
import GuideViewer from './components/guide/GuideViewer';
import MetroMapView from './components/guide/MetroMapView';
import NodeInspector from './components/guide/NodeInspector';
import QuizWorkspace from './components/quizzes/QuizWorkspace';
import CurriculumWorkspace from './components/curriculums/CurriculumWorkspace';

const App = observer(function App() {
  useEffect(() => {
    void studio.init();

    const handleResize = () => {
      studio.setViewportWidth(window.innerWidth);
    };

    const handleGlobalWheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest('.qst-metro-map')) {
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (e.deltaY < 0) {
          studio.zoomIn();
        } else if (e.deltaY > 0) {
          studio.zoomOut();
        }
      }
    };

    const handleGlobalKeydown = (e: KeyboardEvent) => {
      const isCmd = e.metaKey || e.ctrlKey;

      if (isCmd && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        studio.zoomIn();
        return;
      }

      if (isCmd && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        studio.zoomOut();
        return;
      }

      if (isCmd && e.key === '0') {
        e.preventDefault();
        studio.resetZoom();
        return;
      }

      if (isCmd && (e.key === 'p' || e.key === 'P' || e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        studio.showCommandPalette = !studio.showCommandPalette;
        return;
      }

      if (isCmd && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        if (studio.workspaceMode === 'curriculums') {
          studio.toggleCurriculumSidebar();
        } else if (studio.workspaceMode === 'quizzes') {
          studio.toggleQuizSidebar();
        } else {
          studio.toggleLeftPane();
        }
        return;
      }

      if (isCmd && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        void studio.handleNativeFolderPick();
        return;
      }

      if (isCmd && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        void studio.refreshWorkspace(
          { graph: true, items: true, quizzes: true, curriculums: true },
          false
        );
        return;
      }

      if (isCmd && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        if (studio.activeRightTab === 'questions') {
          void studio.saveItem();
        }
        return;
      }

      if (
        e.key === 'Escape' &&
        studio.isCompactViewport &&
        (studio.leftPaneOpen ||
          studio.rightPaneOpen ||
          studio.quizSidebarOpen ||
          studio.curriculumSidebarOpen ||
          studio.curriculumInspectorOpen)
      ) {
        studio.closeMobileDrawers();
        return;
      }

      studio.handleStudyKeydown(e);
    };

    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('wheel', handleGlobalWheel, { passive: false });
    window.addEventListener('resize', handleResize);

    let offWorkspaceChanged: (() => void) | null = null;
    if (typeof window !== 'undefined' && (window as any).runtime) {
      offWorkspaceChanged = EventsOn('workspace:changed', (payload: WorkspaceChangeFlags) => {
        void studio.refreshWorkspace(
          payload || { graph: true, items: true, quizzes: true, curriculums: true },
          true
        );
      });
    }

    return () => {
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('resize', handleResize);
      if (offWorkspaceChanged) offWorkspaceChanged();
    };
  }, []);

  const { leftWidth: graphLeftWidth, rightWidth: graphRightWidth } = studio.graphPanelWidths;
  let stageGridTemplateColumns = 'minmax(0, 1fr)';
  if (!studio.isCompactViewport) {
    if (studio.leftPaneOpen && studio.rightPaneOpen) {
      stageGridTemplateColumns = `${graphLeftWidth}px minmax(0, 1fr) ${graphRightWidth}px`;
    } else if (!studio.leftPaneOpen && studio.rightPaneOpen) {
      stageGridTemplateColumns = `minmax(0, 1fr) ${graphRightWidth}px`;
    } else if (studio.leftPaneOpen && !studio.rightPaneOpen) {
      stageGridTemplateColumns = `${graphLeftWidth}px minmax(0, 1fr)`;
    }
  }

  return (
    <div className="flex flex-col h-full w-full bg-primary overflow-hidden">
      <TopBar />
      <CommandPalette />

      {!studio.graph ? (
        <div className="flex-1 flex justify-center items-center bg-primary p-5">
          <div className="w-[480px] max-w-full bg-surface border border-border rounded-[6px] p-7 flex flex-col gap-5 shadow-[var(--shadow-popover)]">
            <div className="text-center">
              <span className="bg-accent text-dark font-extrabold text-[10px] px-[7px] py-0.5 rounded-[3px] tracking-[0.8px]">
                Qst Studio
              </span>
              <h2 className="mt-2.5 mb-1 text-[18px] font-semibold text-main">
                Knowledge Graph Editing and Review
              </h2>
              <p className="m-0 text-xs text-dim leading-[1.5]">
                Explore Quest knowledge graphs, read line-anchored guides, and author questions.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                className="btn btn-primary h-9 text-xs font-medium"
                onClick={() => void studio.handleNativeFolderPick()}
              >
                Open Directory...
              </button>
            </div>

            {studio.recentGraphs.length > 0 && (
              <div>
                <h3 className="text-[10px] font-bold uppercase text-dim tracking-[0.5px] mt-0 mb-1.5">
                  Recent Workspaces
                </h3>
                <div className="flex flex-col gap-1 max-h-[170px] overflow-y-auto">
                  {studio.recentGraphs.map((rPath) => (
                    <button
                      key={rPath}
                      type="button"
                      className="w-full flex flex-col items-start gap-0.5 bg-card border border-border px-2.5 py-[7px] rounded text-main cursor-pointer text-[11px] text-left transition-colors duration-100 hover:bg-card-hover hover:border-border-focus"
                      onClick={() => void studio.handleLoadGraph(rPath)}
                      title={rPath}
                    >
                      <span className="font-semibold text-main whitespace-nowrap overflow-hidden text-ellipsis w-full">
                        {getDirectoryName(rPath)}
                      </span>
                      <span className="text-[9px] text-dim whitespace-nowrap overflow-hidden text-ellipsis w-full">
                        {rPath}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between flex-wrap gap-2 border-t border-border pt-3.5">
              <div className="text-[10px] text-dim flex items-center gap-1">
                <kbd className="bg-card border border-border rounded-[3px] px-1 py-px text-muted">
                  Ctrl+P
                </kbd>{' '}
                Search
              </div>
              <div className="text-[10px] text-dim flex items-center gap-1">
                <kbd className="bg-card border border-border rounded-[3px] px-1 py-px text-muted">
                  Ctrl+O
                </kbd>{' '}
                Open
              </div>
              <div className="text-[10px] text-dim flex items-center gap-1">
                <kbd className="bg-card border border-border rounded-[3px] px-1 py-px text-muted">
                  Ctrl+B
                </kbd>{' '}
                Sidebar
              </div>
              <div className="text-[10px] text-dim flex items-center gap-1">
                <kbd className="bg-card border border-border rounded-[3px] px-1 py-px text-muted">
                  Ctrl+±
                </kbd>{' '}
                Zoom
              </div>
            </div>
          </div>
        </div>
      ) : studio.workspaceMode === 'curriculums' ? (
        <CurriculumWorkspace />
      ) : studio.workspaceMode === 'quizzes' ? (
        <QuizWorkspace />
      ) : (
        <div
          className="flex-1 grid overflow-hidden relative"
          style={{ gridTemplateColumns: stageGridTemplateColumns }}
        >
          {studio.isCompactViewport && (studio.leftPaneOpen || studio.rightPaneOpen) && (
            <button
              type="button"
              className="absolute inset-0 bg-[var(--scrim-bg)] border-none p-0 m-0 z-30 cursor-pointer"
              aria-label="Close panel"
              onClick={() => studio.closeMobileDrawers()}
            />
          )}

          {studio.leftPaneOpen && (
            <div
              className={`flex flex-col min-h-0 min-w-0 ${
                studio.isCompactViewport
                  ? 'overflow-hidden absolute top-0 bottom-0 left-0 w-[min(280px,85vw)] z-40 shadow-[var(--shadow-drawer)]'
                  : 'relative'
              }`}
            >
              <GuideSidebar />
              {!studio.isCompactViewport && (
                <PanelResizeHandle
                  side="left"
                  width={graphLeftWidth}
                  minWidth={PANEL_WIDTH_CONFIGS.graphLeft.minWidth}
                  maxWidth={PANEL_WIDTH_CONFIGS.graphLeft.maxWidth}
                  label="Resize guide sidebar"
                  onResize={(nextWidth) =>
                    studio.setPanelWidth('graphLeft', nextWidth, {
                      oppositeOpenWidth: graphRightWidth
                    })
                  }
                  onReset={() => studio.resetPanelWidth('graphLeft')}
                />
              )}
            </div>
          )}

          {studio.graphCenterView === 'map' ? <MetroMapView /> : <GuideViewer />}

          {studio.rightPaneOpen && (
            <div
              className={`flex flex-col min-h-0 min-w-0 ${
                studio.isCompactViewport
                  ? 'overflow-hidden absolute top-0 bottom-0 right-0 w-[min(380px,92vw)] z-40 shadow-[var(--shadow-drawer)]'
                  : 'relative'
              }`}
            >
              {!studio.isCompactViewport && (
                <PanelResizeHandle
                  side="right"
                  width={graphRightWidth}
                  minWidth={PANEL_WIDTH_CONFIGS.graphRight.minWidth}
                  maxWidth={PANEL_WIDTH_CONFIGS.graphRight.maxWidth}
                  label="Resize node inspector"
                  onResize={(nextWidth) =>
                    studio.setPanelWidth('graphRight', nextWidth, {
                      oppositeOpenWidth: graphLeftWidth
                    })
                  }
                  onReset={() => studio.resetPanelWidth('graphRight')}
                />
              )}
              <NodeInspector />
            </div>
          )}
        </div>
      )}

      <StatusBar />
    </div>
  );
});

export default App;
