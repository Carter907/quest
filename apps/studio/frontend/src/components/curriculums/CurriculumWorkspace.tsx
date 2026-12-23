import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { PANEL_WIDTH_CONFIGS } from '../../stores/panelWidths';
import PanelResizeHandle from '../layout/PanelResizeHandle';
import CurriculumSidebar from './CurriculumSidebar';
import CurriculumView from './CurriculumView';
import CurriculumInspector from './CurriculumInspector';

const CurriculumWorkspace = observer(function CurriculumWorkspace() {
  const showSidebar = studio.layout.curriculumSidebarOpen;
  const showInspector = studio.layout.curriculumInspectorOpen;
  const { leftWidth, rightWidth } = studio.layout.curriculumPanelWidths;

  let gridTemplateColumns = 'minmax(0, 1fr)';
  if (!studio.layout.isCompactViewport) {
    if (showSidebar && showInspector) {
      gridTemplateColumns = `${leftWidth}px minmax(0, 1fr) ${rightWidth}px`;
    } else if (showSidebar && !showInspector) {
      gridTemplateColumns = `${leftWidth}px minmax(0, 1fr)`;
    } else if (!showSidebar && showInspector) {
      gridTemplateColumns = `minmax(0, 1fr) ${rightWidth}px`;
    }
  }

  return (
    <div
      className="flex-1 grid overflow-hidden relative"
      style={{ gridTemplateColumns }}
    >
      {studio.layout.isCompactViewport && (showSidebar || showInspector) && (
        <button
          type="button"
          className="absolute inset-0 bg-scrim border-none p-0 m-0 z-30 cursor-pointer"
          aria-label="Close panel"
          onClick={() => studio.layout.closeMobileDrawers()}
        />
      )}

      {showSidebar && (
        <div
          className={`flex flex-col min-h-0 min-w-0 ${
            studio.layout.isCompactViewport
              ? 'overflow-hidden absolute top-0 bottom-0 left-0 w-[min(290px,85vw)] z-40 shadow-[var(--shadow-drawer)]'
              : 'relative'
          }`}
        >
          <CurriculumSidebar />
          {!studio.layout.isCompactViewport && (
            <PanelResizeHandle
              side="left"
              width={leftWidth}
              minWidth={PANEL_WIDTH_CONFIGS.curriculumLeft.minWidth}
              maxWidth={PANEL_WIDTH_CONFIGS.curriculumLeft.maxWidth}
              label="Resize curriculum sidebar"
              onResize={(nextWidth) =>
                studio.layout.setPanelWidth('curriculumLeft', nextWidth, {
                  oppositeOpenWidth: rightWidth
                })
              }
              onReset={() => studio.layout.resetPanelWidth('curriculumLeft')}
            />
          )}
        </div>
      )}

      <CurriculumView />

      {showInspector && (
        <div
          className={`flex flex-col min-h-0 min-w-0 ${
            studio.layout.isCompactViewport
              ? 'overflow-hidden absolute top-0 bottom-0 right-0 w-[min(360px,90vw)] z-40 shadow-[var(--shadow-drawer)]'
              : 'relative'
          }`}
        >
          {!studio.layout.isCompactViewport && (
            <PanelResizeHandle
              side="right"
              width={rightWidth}
              minWidth={PANEL_WIDTH_CONFIGS.curriculumRight.minWidth}
              maxWidth={PANEL_WIDTH_CONFIGS.curriculumRight.maxWidth}
              label="Resize curriculum inspector"
              onResize={(nextWidth) =>
                studio.layout.setPanelWidth('curriculumRight', nextWidth, {
                  oppositeOpenWidth: leftWidth
                })
              }
              onReset={() => studio.layout.resetPanelWidth('curriculumRight')}
            />
          )}
          <CurriculumInspector />
        </div>
      )}
    </div>
  );
});

export default CurriculumWorkspace;
