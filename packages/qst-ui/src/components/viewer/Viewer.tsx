import { useEffect, useMemo, type ComponentProps, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { QstProvider } from '../../backend';
import { PANEL_WIDTH_CONFIGS } from '../../stores/panelWidths';
import { nameFolder } from '../../stores/viewer/guideLists';
import type { ViewerStore } from '../../stores/viewer/viewerStore';
import CommandPalette, { type PaletteItem } from '../layout/CommandPalette';
import PanelResizeHandle from '../layout/PanelResizeHandle';
import GuideSidebar from '../guide/GuideSidebar';
import GuideViewer from '../guide/GuideViewer';
import MetroMapView from '../guide/MetroMapView';
import NodeInspector from '../guide/NodeInspector';
import QuizWorkspace from '../quizzes/QuizWorkspace';
import CurriculumWorkspace from '../curriculums/CurriculumWorkspace';
import GuideEnd from './GuideEnd';
import Notices from './Notices';
import NotesPanel from './NotesPanel';
import ViewerTopBar from './ViewerTopBar';
import Welcome from './Welcome';

function buildPaletteActions(studio: ViewerStore): PaletteItem[] {
  const { notes } = studio;
  const noteActions: PaletteItem[] = notes
    ? [
        {
          id: 'act-tab-notes',
          label: 'Right Panel: Show Notes',
          category: 'action',
          action: () => studio.showNotes()
        },
        { id: 'act-new-note', label: 'New Note', category: 'action', action: notes.startNew }
      ]
    : [];
  return [
    ...noteActions,
    {
      id: 'act-about-graph',
      label: 'About This Graph',
      category: 'action',
      action: () => studio.showWelcome()
    },
    {
      id: 'act-copy-link',
      label: 'Copy Shareable Link to Current View',
      category: 'action',
      action: () => {
        void studio.copyCurrentLink();
      }
    },
    {
      id: 'act-export-progress',
      label: 'Export Study Progress (JSON)',
      category: 'action',
      action: () => studio.exportProgressFile()
    }
  ];
}

/** Panels the welcome page doesn't have. */
const WELCOME_HIDDEN_ACTIONS = ['act-about-graph', 'act-sidebar', 'act-inspector'];

/** Whether Escape belongs to an open dialog, an open option list or the field being typed in. */
function closesSomethingElse(target: EventTarget | null): boolean {
  return (
    document.querySelector('[aria-modal="true"], [role="listbox"]') !== null ||
    (target instanceof Element &&
      target.closest('input, textarea, select, math-field, [contenteditable="true"]') !== null)
  );
}

export interface ViewerProps {
  store: ViewerStore;
  /** Shown after the graph's title, for an app that has more than one mode. */
  modeSwitch?: ReactNode;
  renderEssayDictationSlot?: ComponentProps<typeof QstProvider>['renderEssayDictationSlot'];
}

/** The whole viewer for one graph, filling its parent. */
const Viewer = observer(function Viewer({
  store: studio,
  modeSwitch,
  renderEssayDictationSlot
}: ViewerProps) {
  const paletteActions = useMemo(() => buildPaletteActions(studio), [studio]);

  useEffect(() => {
    void studio.init();

    const handleResize = () => {
      studio.layout.setViewportWidth(window.innerWidth);
    };
    const handlePopState = () => {
      void studio.handlePopState();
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
        studio.toggleSidebar();
        return;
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

      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        studio.workspaceMode === 'graph' &&
        studio.selectedRanges.length > 0 &&
        !closesSomethingElse(e.target)
      ) {
        studio.clearLineAnchor();
        return;
      }

      studio.handleStudyKeydown(e);
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (studio.notes?.draftChanged) e.preventDefault();
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('wheel', handleGlobalWheel, { passive: false });
    window.addEventListener('resize', handleResize);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [studio]);

  const { notes } = studio;
  const extraTabs = notes && [
    {
      id: 'notes',
      label: (
        <>
          Notes
          {notes.guideNotes.length > 0 && (
            <span className="font-mono text-[10px] text-dim">{notes.guideNotes.length}</span>
          )}
        </>
      ),
      content: <NotesPanel notes={notes} />
    }
  ];

  const { leftWidth: graphLeftWidth, rightWidth: graphRightWidth } =
    studio.layout.graphPanelWidths;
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
        <ViewerTopBar modeSwitch={modeSwitch} />
        <CommandPalette
          extraActions={paletteActions}
          hiddenActionIds={studio.welcomeOpen ? WELCOME_HIDDEN_ACTIONS : undefined}
        />

        {studio.loading ? (
          <div className="flex-1 flex justify-center items-center bg-primary p-5">
            <div className="w-[440px] max-w-full bg-surface border border-border rounded-[6px] p-7 flex flex-col items-center text-center gap-3 shadow-[var(--shadow-popover)]">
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
            <div className="w-[440px] max-w-full bg-surface border border-border rounded-[6px] p-7 flex flex-col items-center text-center gap-3 shadow-[var(--shadow-popover)]">
              <span className="bg-accent text-dark font-extrabold text-[10px] px-[7px] py-0.5 rounded-[3px] tracking-[0.8px] uppercase">
                Quest
              </span>
              <h2 className="mt-1 mb-0 text-[17px] font-semibold text-main">
                Unable to Load Knowledge Graph
              </h2>
              <p className="m-0 text-xs text-status-error leading-[1.5] break-words">
                {studio.loadError || 'Manifest data could not be loaded.'}
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void studio.loadBundle(true)}
              >
                Retry
              </button>
              {studio.options.libraryUrl && (
                <a
                  href={studio.options.libraryUrl}
                  className="text-xs text-muted underline decoration-border underline-offset-[3px] hover:text-main hover:decoration-border-focus"
                >
                  All graphs
                </a>
              )}
            </div>
          </div>
        ) : studio.welcomeOpen ? (
          <Welcome />
        ) : studio.workspaceMode === 'curriculums' ? (
          <CurriculumWorkspace />
        ) : studio.workspaceMode === 'quizzes' ? (
          <QuizWorkspace />
        ) : (
          <div
            className="flex-1 grid overflow-hidden relative"
            style={{ gridTemplateColumns: stageGridTemplateColumns }}
          >
            {studio.layout.isCompactViewport &&
              (studio.layout.leftPaneOpen || studio.layout.rightPaneOpen) && (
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
                <GuideSidebar getFolderName={(folder) => nameFolder(folder.path)} />
                {!studio.layout.isCompactViewport && (
                  <PanelResizeHandle
                    side="left"
                    width={graphLeftWidth}
                    minWidth={PANEL_WIDTH_CONFIGS.graphLeft.minWidth}
                    maxWidth={PANEL_WIDTH_CONFIGS.graphLeft.maxWidth}
                    label="Resize guides sidebar"
                    onResize={(nextWidth) => studio.layout.setPanelWidth('graphLeft', nextWidth)}
                    onReset={() => studio.layout.resetPanelWidth('graphLeft')}
                  />
                )}
              </div>
            )}

            {studio.layout.graphCenterView === 'map' ? (
              <MetroMapView />
            ) : (
              <GuideViewer
                focused
                endSlot={<GuideEnd />}
                readingPositions={studio.readingPositions}
              />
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
                    label="Resize inspector panel"
                    onResize={(nextWidth) => studio.layout.setPanelWidth('graphRight', nextWidth)}
                    onReset={() => studio.layout.resetPanelWidth('graphRight')}
                  />
                )}
                <NodeInspector extraTabs={extraTabs} />
              </div>
            )}
          </div>
        )}

        <Notices />
      </div>
    </QstProvider>
  );
});

export default Viewer;
