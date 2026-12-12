import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from './state';
import TopBar from './components/layout/TopBar';
import StatusBar from './components/layout/StatusBar';
import CommandPalette from './components/layout/CommandPalette';
import GuideSidebar from './components/guide/GuideSidebar';
import GuideViewer from './components/guide/GuideViewer';
import NodeInspector from './components/guide/NodeInspector';
import QuizWorkspace from './components/quizzes/QuizWorkspace';

const App = observer(function App() {
  useEffect(() => {
    void studio.init();

    const handleResize = () => {
      studio.setViewportWidth(window.innerWidth);
    };
    const handlePopState = () => {
      void studio.handlePopState();
    };
    const handleGlobalWheel = (e: WheelEvent) => {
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
        if (studio.workspaceMode === 'quizzes') {
          studio.toggleQuizSidebar();
        } else {
          studio.toggleLeftPane();
        }
        return;
      }

      if (
        e.key === 'Escape' &&
        studio.isCompactViewport &&
        (studio.leftPaneOpen || studio.rightPaneOpen || studio.quizSidebarOpen)
      ) {
        studio.closeMobileDrawers();
        return;
      }

      studio.handleStudyKeydown(e);
    };

    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('wheel', handleGlobalWheel, { passive: false });
    window.addEventListener('resize', handleResize);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  let stageGridCols = 'grid-cols-1';
  if (!studio.isCompactViewport) {
    if (studio.leftPaneOpen && studio.rightPaneOpen) {
      stageGridCols = 'grid-cols-[220px_1fr_320px]';
    } else if (!studio.leftPaneOpen && studio.rightPaneOpen) {
      stageGridCols = 'grid-cols-[1fr_320px]';
    } else if (studio.leftPaneOpen && !studio.rightPaneOpen) {
      stageGridCols = 'grid-cols-[220px_1fr]';
    }
  }

  return (
    <div className="flex flex-col h-full w-full bg-primary overflow-hidden">
      <TopBar />
      <CommandPalette />

      {studio.loading ? (
        <div className="flex-1 flex justify-center items-center bg-primary p-5">
          <div className="w-[440px] max-w-full bg-surface border border-border rounded-[6px] p-7 flex flex-col items-center text-center gap-3 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
            <span className="bg-accent text-dark font-extrabold text-[10px] px-[7px] py-0.5 rounded-[3px] tracking-[0.8px] uppercase">
              Quest
            </span>
            <h2 className="mt-1 mb-0 text-[17px] font-semibold text-main">
              Loading Knowledge Graph...
            </h2>
            <p className="m-0 text-xs text-dim leading-[1.5]">
              Fetching graph manifest and study guides.
            </p>
          </div>
        </div>
      ) : studio.loadError || !studio.graph ? (
        <div className="flex-1 flex justify-center items-center bg-primary p-5">
          <div className="w-[440px] max-w-full bg-surface border border-border rounded-[6px] p-7 flex flex-col items-center text-center gap-3 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
            <span className="bg-accent text-dark font-extrabold text-[10px] px-[7px] py-0.5 rounded-[3px] tracking-[0.8px] uppercase">
              Quest
            </span>
            <h2 className="mt-1 mb-0 text-[17px] font-semibold text-main">
              Unable to Load Knowledge Graph
            </h2>
            <p className="m-0 text-xs text-[#f85149] leading-[1.5] break-words">
              {studio.loadError || 'Manifest data could not be loaded.'}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void studio.loadBundle(true)}
            >
              Retry
            </button>
          </div>
        </div>
      ) : studio.workspaceMode === 'quizzes' ? (
        <QuizWorkspace />
      ) : (
        <div className={`flex-1 grid overflow-hidden relative ${stageGridCols}`}>
          {studio.isCompactViewport && (studio.leftPaneOpen || studio.rightPaneOpen) && (
            <button
              type="button"
              className="absolute inset-0 bg-black/55 border-none p-0 m-0 z-30 cursor-pointer"
              aria-label="Close panel"
              onClick={() => studio.closeMobileDrawers()}
            />
          )}

          {studio.leftPaneOpen && (
            <div
              className={`flex flex-col overflow-hidden min-h-0 ${
                studio.isCompactViewport
                  ? 'absolute top-0 bottom-0 left-0 w-[min(280px,85vw)] z-40 shadow-[0_12px_32px_rgba(0,0,0,0.75)]'
                  : ''
              }`}
            >
              <GuideSidebar />
            </div>
          )}

          <GuideViewer />

          {studio.rightPaneOpen && (
            <div
              className={`flex flex-col overflow-hidden min-h-0 ${
                studio.isCompactViewport
                  ? 'absolute top-0 bottom-0 right-0 w-[min(380px,92vw)] z-40 shadow-[0_12px_32px_rgba(0,0,0,0.75)]'
                  : ''
              }`}
            >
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
