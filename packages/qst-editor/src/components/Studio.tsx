import { lazy, Suspense, useEffect, type ComponentProps, type ReactNode } from 'react';
import { reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import { QstProvider } from '@qst/ui/backend';
import { PANEL_WIDTH_CONFIGS } from '@qst/ui/stores/panelWidths';
import PanelResizeHandle from '@qst/ui/components/layout/PanelResizeHandle';
import type { PaletteItem } from '@qst/ui/components/layout/CommandPalette';
import type { StudioStore } from '../stores/studioStore';
import StatusBar from './layout/StatusBar';
import ToastViewport from './layout/ToastViewport';
import CommandPalette from './layout/CommandPalette';
import GuideSidebar from './guide/GuideSidebar';
import GuideViewer from './guide/GuideViewer';
import NodeInspector from './guide/NodeInspector';
import WorkspaceSettingsModal from './graph/WorkspaceSettingsModal';
import GraphHealthDrawer from './graph/GraphHealthDrawer';
import UnsavedChangesModal from './guide/UnsavedChangesModal';
import NewGuideModal from './guide/NewGuideModal';
import GuideLifecycleModals from './guide/GuideLifecycleModals';
import NewCurriculumModal from './curriculums/NewCurriculumModal';
import CurriculumLifecycleModals from './curriculums/CurriculumLifecycleModals';

const MetroMapView = lazy(() => import('./guide/MetroMapView'));
const QuizWorkspace = lazy(() => import('@qst/ui/components/quizzes/QuizWorkspace'));
const CurriculumWorkspace = lazy(() => import('./curriculums/CurriculumWorkspace'));

export interface StudioProps {
  store: StudioStore;
  topBar: ReactNode;
  /** Shown while no graph is open. */
  start: ReactNode;
  /** The app's own dialogs. */
  dialogs?: ReactNode;
  /** The app's own entries in the search box. */
  paletteActions?: PaletteItem[];
  renderEssayDictationSlot?: ComponentProps<typeof QstProvider>['renderEssayDictationSlot'];
}

/** The whole editor for one graph, filling its parent. The app opens the graph. */
const Studio = observer(function Studio({
  store: studio,
  topBar,
  start,
  dialogs,
  paletteActions,
  renderEssayDictationSlot
}: StudioProps) {
  useEffect(() => {
    const handleResize = () => {
      studio.layout.setViewportWidth(window.innerWidth);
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

    const autoSave = () => {
      studio.editor.autoSaveGuideDraft();
      studio.curriculum.autoSaveDraft();
    };

    const handleFocusOut = (e: FocusEvent) => {
      // Moving to the editor's own search panel isn't leaving it.
      const editor = e.target instanceof Element ? e.target.closest('.cm-editor') : null;
      if (editor && e.relatedTarget instanceof Node && editor.contains(e.relatedTarget)) return;
      autoSave();
    };

    const handleClick = () => {
      // Removing a tag or link removes its button too, so no focus change follows the edit.
      if (!document.activeElement?.closest('input, textarea, select, .cm-editor')) autoSave();
    };

    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('click', handleClick);
    window.addEventListener('blur', autoSave);
    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('resize', handleResize);

    const offWorkspaceChanged = studio.client.onWorkspaceChanged((changes) => {
      void studio.refreshWorkspace(
        changes || { graph: true, items: true, quizzes: true, curriculums: true },
        true
      );
    });
    const offCloseRequested = studio.client.onCloseRequested(() => {
      void studio.curriculum.runWithUnsavedGuard('close Quest Studio', () => {
        studio.editor.handleWindowCloseRequested();
      });
    });

    const disposeDirtyReaction = reaction(
      () =>
        studio.editor.isGuideDraftDirty ||
        studio.curriculum.isDraftDirty ||
        studio.builder.isDirty,
      (dirty) => {
        studio.editor.syncUnsavedChangesToHost(dirty);
      },
      { fireImmediately: true }
    );

    return () => {
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('click', handleClick);
      window.removeEventListener('blur', autoSave);
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('resize', handleResize);
      offWorkspaceChanged();
      offCloseRequested();
      disposeDirtyReaction();
    };
  }, [studio]);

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
      renderEssayDictationSlot={renderEssayDictationSlot}
    >
      <div className="flex flex-col h-full w-full bg-primary overflow-hidden">
        {topBar}
        <CommandPalette appActions={paletteActions} />
        {dialogs}
        <WorkspaceSettingsModal />
        <GraphHealthDrawer />
        <NewGuideModal />
        <GuideLifecycleModals />
        <NewCurriculumModal />
        <CurriculumLifecycleModals />
        <UnsavedChangesModal />

        {!studio.graph ? (
          start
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

export default Studio;
