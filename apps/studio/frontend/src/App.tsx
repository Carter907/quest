import { lazy, Suspense, useEffect } from 'react';
import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { QstProvider } from '@qst/ui/backend';
import { PANEL_WIDTH_CONFIGS } from '@qst/ui/stores/panelWidths';
import PanelResizeHandle from '@qst/ui/components/layout/PanelResizeHandle';
import { studio, type WorkspaceChangeFlags } from './state';
import { getDirectoryName } from './stores/types';
import { EventsOn } from '../wailsjs/runtime/runtime.js';
import TopBar from './components/layout/TopBar';
import StatusBar from './components/layout/StatusBar';
import ToastViewport from './components/layout/ToastViewport';
import CommandPalette from './components/layout/CommandPalette';
import GuideSidebar from './components/guide/GuideSidebar';
import GuideViewer from './components/guide/GuideViewer';
import NodeInspector from './components/guide/NodeInspector';
import EssayDictationSlot from './components/practice/EssayDictationSlot';
import NewGraphModal from './components/graph/NewGraphModal';
import WorkspaceSettingsModal from './components/graph/WorkspaceSettingsModal';
import GraphHealthDrawer from './components/graph/GraphHealthDrawer';
import UnsavedChangesModal from './components/guide/UnsavedChangesModal';
import NewGuideModal from './components/guide/NewGuideModal';
import GuideLifecycleModals from './components/guide/GuideLifecycleModals';
import NewCurriculumModal from './components/curriculums/NewCurriculumModal';
import CurriculumLifecycleModals from './components/curriculums/CurriculumLifecycleModals';

const MetroMapView = lazy(() => import('./components/guide/MetroMapView'));
const QuizWorkspace = lazy(() => import('@qst/ui/components/quizzes/QuizWorkspace'));
const CurriculumWorkspace = lazy(() => import('./components/curriculums/CurriculumWorkspace'));

const App = observer(function App() {
  useEffect(() => {
    void studio.init();

    const handleResize = () => {
      studio.layout.setViewportWidth(window.innerWidth);
    };

    const handleGlobalWheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest('.qst-metro-map')) {
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (e.deltaY < 0) {
          studio.layout.zoomIn();
        } else if (e.deltaY > 0) {
          studio.layout.zoomOut();
        }
      }
    };

    const handleGlobalKeydown = (e: KeyboardEvent) => {
      const isCmd = e.metaKey || e.ctrlKey;

      if (isCmd && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        studio.layout.zoomIn();
        return;
      }

      if (isCmd && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        studio.layout.zoomOut();
        return;
      }

      if (isCmd && e.key === '0') {
        e.preventDefault();
        studio.layout.resetZoom();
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
          studio.layout.toggleCurriculumSidebar();
        } else if (studio.workspaceMode === 'quizzes') {
          studio.layout.toggleQuizSidebar();
        } else {
          studio.layout.toggleLeftPane();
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
        if (studio.workspaceMode === 'curriculums' && studio.curriculum.isEditing) {
          void studio.curriculum.saveDraft();
        } else if (studio.workspaceMode === 'graph' && studio.editor.isGuideEditing) {
          void studio.editor.saveGuideDraft();
        } else if (studio.layout.activeRightTab === 'questions') {
          void studio.builder.saveItem();
        }
        return;
      }

      if (
        isCmd &&
        (e.key === 'e' || e.key === 'E') &&
        !studio.showCommandPalette &&
        !studio.showNewGraphModal &&
        !studio.showSettingsModal &&
        !studio.showNewGuideModal &&
        !studio.lifecycleModal &&
        !studio.editor.pendingUnsavedGuard &&
        !studio.curriculum.showNewCurriculumModal &&
        !studio.curriculum.lifecycleModal &&
        !studio.curriculum.pendingUnsavedGuard
      ) {
        if (studio.workspaceMode === 'graph' && studio.selectedGuide) {
          e.preventDefault();
          if (studio.editor.isGuideEditing) {
            studio.editor.exitGuideEditMode(false);
          } else {
            studio.editor.startEditingGuide();
          }
          return;
        }
        if (studio.workspaceMode === 'curriculums' && studio.curriculum.selectedCurriculum) {
          e.preventDefault();
          if (studio.curriculum.isEditing) {
            studio.curriculum.exitEditMode(false);
          } else {
            studio.curriculum.startEditing();
          }
          return;
        }
      }

      if (
        e.key === 'Escape' &&
        studio.layout.isCompactViewport &&
        (studio.layout.leftPaneOpen ||
          studio.layout.rightPaneOpen ||
          studio.layout.quizSidebarOpen ||
          studio.layout.curriculumSidebarOpen ||
          studio.layout.curriculumInspectorOpen)
      ) {
        studio.layout.closeMobileDrawers();
        return;
      }

      studio.handleStudyKeydown(e);
    };

    const handleFocusOut = (e: FocusEvent) => {
      // Moving to the editor's own search panel isn't leaving it.
      const editor = e.target instanceof Element ? e.target.closest('.cm-editor') : null;
      if (editor && e.relatedTarget instanceof Node && editor.contains(e.relatedTarget)) return;
      studio.editor.autoSaveGuideDraft();
    };

    const handleClick = () => {
      // Removing a tag or link removes its button too, so no focus change follows the edit.
      if (!document.activeElement?.closest('input, textarea, select, .cm-editor')) {
        studio.editor.autoSaveGuideDraft();
      }
    };

    const handleWindowBlur = () => studio.editor.autoSaveGuideDraft();

    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('click', handleClick);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('wheel', handleGlobalWheel, { passive: false });
    window.addEventListener('resize', handleResize);

    let offWorkspaceChanged: (() => void) | null = null;
    let offCloseRequested: (() => void) | null = null;
    if (typeof window !== 'undefined' && (window as any).runtime) {
      offWorkspaceChanged = EventsOn('workspace:changed', (payload: WorkspaceChangeFlags) => {
        void studio.refreshWorkspace(
          payload || { graph: true, items: true, quizzes: true, curriculums: true },
          true
        );
      });
      offCloseRequested = EventsOn('app:close-requested', () => {
        if (studio.curriculum.isDraftDirty) {
          studio.curriculum.runWithUnsavedGuard('close Quest Studio', () => {
            studio.editor.handleWindowCloseRequested();
          });
        } else {
          studio.editor.handleWindowCloseRequested();
        }
      });
    }

    const disposeDirtyReaction = reaction(
      () => studio.editor.isGuideDraftDirty || studio.curriculum.isDraftDirty,
      (dirty) => {
        studio.editor.syncUnsavedChangesToHost(dirty);
      },
      { fireImmediately: true }
    );

    return () => {
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('click', handleClick);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('resize', handleResize);
      if (offWorkspaceChanged) offWorkspaceChanged();
      if (offCloseRequested) offCloseRequested();
      disposeDirtyReaction();
    };
  }, []);

  const { leftWidth: graphLeftWidth, rightWidth: graphRightWidth } = studio.layout.graphPanelWidths;
  let stageGridTemplateColumns = 'minmax(0, 1fr)';
  if (!studio.layout.isCompactViewport) {
    if (studio.layout.leftPaneOpen && studio.layout.rightPaneOpen) {
      stageGridTemplateColumns = `${graphLeftWidth}px minmax(0, 1fr) ${graphRightWidth}px`;
    } else if (!studio.layout.leftPaneOpen && studio.layout.rightPaneOpen) {
      stageGridTemplateColumns = `minmax(0, 1fr) ${graphRightWidth}px`;
    } else if (studio.layout.leftPaneOpen && !studio.layout.rightPaneOpen) {
      stageGridTemplateColumns = `${graphLeftWidth}px minmax(0, 1fr)`;
    }
  }

  return (
    <QstProvider
      backend={studio.backend}
      store={studio}
      renderEssayDictationSlot={(props) => <EssayDictationSlot {...props} />}
    >
      <div className="flex flex-col h-full w-full bg-primary overflow-hidden">
      <TopBar />
      <CommandPalette />
      <NewGraphModal />
      <WorkspaceSettingsModal />
      <GraphHealthDrawer />
      <NewGuideModal />
      <GuideLifecycleModals />
      <NewCurriculumModal />
      <CurriculumLifecycleModals />
      <UnsavedChangesModal />

      {!studio.graph ? (
        <div className="flex-1 flex justify-center items-center bg-primary p-5">
          <div className="w-[480px] max-w-full bg-surface border border-border rounded-[2px] p-8 flex flex-col gap-6 shadow-[var(--shadow-popover)]">
            <div className="text-center border-b border-border pb-5">
              <span className="inline-block font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-accent border-b border-accent/60 pb-1">
                Quest Studio
              </span>
              <h2 className="mt-3 mb-1.5 font-serif text-[22px] font-semibold tracking-[-0.015em] text-main">
                Knowledge Graph Editing &amp; Review
              </h2>
              <p className="m-0 font-serif italic text-[13px] text-muted leading-[1.55]">
                Explore Quest knowledge graphs, read line-anchored guides, and author active-recall questions.
              </p>
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                className="btn btn-primary h-9 px-4 text-xs"
                onClick={() => void studio.handleNativeFolderPick()}
              >
                Open Directory…
              </button>
              <button
                type="button"
                className="btn btn-secondary h-9 px-4 text-xs"
                onClick={() => studio.openNewGraphModal()}
              >
                Create New Graph…
              </button>
            </div>

            {studio.recentGraphs.length > 0 && (
              <div>
                <h3 className="font-mono text-[10px] font-semibold uppercase text-dim tracking-[0.08em] mt-0 mb-2">
                  Recent Workspaces
                </h3>
                <div className="flex flex-col max-h-[170px] overflow-y-auto border-t border-border">
                  {studio.recentGraphs.map((rPath) => (
                    <button
                      key={rPath}
                      type="button"
                      className="w-full flex flex-col items-start gap-0.5 bg-transparent border-0 border-b border-border px-2.5 py-2 rounded-none text-main cursor-pointer text-[11.5px] text-left transition-colors duration-130 hover:bg-tint hover:border-b-accent"
                      onClick={() => void studio.handleLoadGraph(rPath)}
                      title={rPath}
                    >
                      <span className="font-medium text-main whitespace-nowrap overflow-hidden text-ellipsis w-full">
                        {getDirectoryName(rPath)}
                      </span>
                      <span className="font-mono text-[9.5px] text-dim whitespace-nowrap overflow-hidden text-ellipsis w-full">
                        {rPath}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between flex-wrap gap-2 border-t border-border pt-3.5 font-mono">
              <div className="text-[10px] text-dim flex items-center gap-1.5">
                <kbd className="border-b border-border-focus px-0.5 text-muted">
                  Ctrl+P
                </kbd>{' '}
                Search
              </div>
              <div className="text-[10px] text-dim flex items-center gap-1.5">
                <kbd className="border-b border-border-focus px-0.5 text-muted">
                  Ctrl+O
                </kbd>{' '}
                Open
              </div>
              <div className="text-[10px] text-dim flex items-center gap-1.5">
                <kbd className="border-b border-border-focus px-0.5 text-muted">
                  Ctrl+B
                </kbd>{' '}
                Sidebar
              </div>
              <div className="text-[10px] text-dim flex items-center gap-1.5">
                <kbd className="border-b border-border-focus px-0.5 text-muted">
                  Ctrl+±
                </kbd>{' '}
                Zoom
              </div>
            </div>
          </div>
        </div>
      ) : studio.workspaceMode === 'curriculums' ? (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-xs text-muted">
              Loading curriculums…
            </div>
          }
        >
          <CurriculumWorkspace />
        </Suspense>
      ) : studio.workspaceMode === 'quizzes' ? (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center text-xs text-muted">
              Loading quizzes…
            </div>
          }
        >
          <QuizWorkspace />
        </Suspense>
      ) : (
        <div
          className="flex-1 grid overflow-hidden relative"
          style={{ gridTemplateColumns: stageGridTemplateColumns }}
        >
          {studio.layout.isCompactViewport && (studio.layout.leftPaneOpen || studio.layout.rightPaneOpen) && (
            <button
              type="button"
              className="absolute inset-0 bg-scrim border-none p-0 m-0 z-30 cursor-pointer"
              aria-label="Close panel"
              onClick={() => studio.layout.closeMobileDrawers()}
            />
          )}

          {studio.layout.leftPaneOpen && (
            <div
              className={`flex flex-col min-h-0 min-w-0 ${
                studio.layout.isCompactViewport
                  ? 'overflow-hidden absolute top-0 bottom-0 left-0 w-[min(280px,85vw)] z-40 shadow-[var(--shadow-drawer)]'
                  : 'relative'
              }`}
            >
              <GuideSidebar />
              {!studio.layout.isCompactViewport && (
                <PanelResizeHandle
                  side="left"
                  width={graphLeftWidth}
                  minWidth={PANEL_WIDTH_CONFIGS.graphLeft.minWidth}
                  maxWidth={PANEL_WIDTH_CONFIGS.graphLeft.maxWidth}
                  label="Resize guide sidebar"
                  onResize={(nextWidth) =>
                    studio.layout.setPanelWidth('graphLeft', nextWidth)
                  }
                  onReset={() => studio.layout.resetPanelWidth('graphLeft')}
                />
              )}
            </div>
          )}

          {studio.graphCenterView === 'map' ? (
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center text-xs text-muted">
                  Loading map…
                </div>
              }
            >
              <MetroMapView />
            </Suspense>
          ) : (
            <GuideViewer />
          )}

          {studio.layout.rightPaneOpen && (
            <div
              className={`flex flex-col min-h-0 min-w-0 ${
                studio.layout.isCompactViewport
                  ? 'overflow-hidden absolute top-0 bottom-0 right-0 w-[min(380px,92vw)] z-40 shadow-[var(--shadow-drawer)]'
                  : 'relative'
              }`}
            >
              {!studio.layout.isCompactViewport && (
                <PanelResizeHandle
                  side="right"
                  width={graphRightWidth}
                  minWidth={PANEL_WIDTH_CONFIGS.graphRight.minWidth}
                  maxWidth={PANEL_WIDTH_CONFIGS.graphRight.maxWidth}
                  label="Resize node inspector"
                  onResize={(nextWidth) =>
                    studio.layout.setPanelWidth('graphRight', nextWidth)
                  }
                  onReset={() => studio.layout.resetPanelWidth('graphRight')}
                />
              )}
              <NodeInspector />
            </div>
          )}
        </div>
      )}

      <StatusBar />
      <ToastViewport />
      </div>
    </QstProvider>
  );
});

export default App;
