import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { PANEL_WIDTH_CONFIGS } from '../../stores/panelWidths';
import PanelResizeHandle from '../layout/PanelResizeHandle';
import CurriculumSidebar from './CurriculumSidebar';
import CurriculumView from './CurriculumView';
import CurriculumInspector from './CurriculumInspector';

const CurriculumWorkspace = observer(function CurriculumWorkspace() {
  const showSidebar = studio.curriculumSidebarOpen;
  const showInspector = studio.curriculumInspectorOpen;
  const { leftWidth, rightWidth } = studio.curriculumPanelWidths;

  let gridTemplateColumns = 'minmax(0, 1fr)';
  if (!studio.isCompactViewport) {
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
      {studio.isCompactViewport && (showSidebar || showInspector) && (
        <button
          type="button"
          className="absolute inset-0 bg-[var(--scrim-bg)] border-none p-0 m-0 z-30 cursor-pointer"
          aria-label="Close panel"
          onClick={() => studio.closeMobileDrawers()}
        />
      )}

      {showSidebar && (
        <div
          className={`flex flex-col min-h-0 min-w-0 ${
            studio.isCompactViewport
              ? 'overflow-hidden absolute top-0 bottom-0 left-0 w-[min(290px,85vw)] z-40 shadow-[var(--shadow-drawer)]'
              : 'relative'
          }`}
        >
          <CurriculumSidebar />
          {!studio.isCompactViewport && (
            <PanelResizeHandle
              side="left"
              width={leftWidth}
              minWidth={PANEL_WIDTH_CONFIGS.curriculumLeft.minWidth}
              maxWidth={PANEL_WIDTH_CONFIGS.curriculumLeft.maxWidth}
              label="Resize curriculum sidebar"
              onResize={(nextWidth) =>
                studio.setPanelWidth('curriculumLeft', nextWidth, {
                  oppositeOpenWidth: rightWidth
                })
              }
              onReset={() => studio.resetPanelWidth('curriculumLeft')}
            />
          )}
        </div>
      )}

      <CurriculumView />

      {showInspector && (
        <div
          className={`flex flex-col min-h-0 min-w-0 ${
            studio.isCompactViewport
              ? 'overflow-hidden absolute top-0 bottom-0 right-0 w-[min(360px,90vw)] z-40 shadow-[var(--shadow-drawer)]'
              : 'relative'
          }`}
        >
          {!studio.isCompactViewport && (
            <PanelResizeHandle
              side="right"
              width={rightWidth}
              minWidth={PANEL_WIDTH_CONFIGS.curriculumRight.minWidth}
              maxWidth={PANEL_WIDTH_CONFIGS.curriculumRight.maxWidth}
              label="Resize curriculum inspector"
              onResize={(nextWidth) =>
                studio.setPanelWidth('curriculumRight', nextWidth, {
                  oppositeOpenWidth: leftWidth
                })
              }
              onReset={() => studio.resetPanelWidth('curriculumRight')}
            />
          )}
          <CurriculumInspector />
        </div>
      )}
    </div>
  );
});

export default CurriculumWorkspace;
