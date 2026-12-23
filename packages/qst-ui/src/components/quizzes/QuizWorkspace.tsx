import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import { PANEL_WIDTH_CONFIGS } from '../../stores/panelWidths';
import PanelResizeHandle from '../layout/PanelResizeHandle';
import QuizSidebar from './QuizSidebar';
import QuizRunner from './QuizRunner';

const QuizWorkspace = observer(function QuizWorkspace() {
  const studio = useQstStore();
  const leftWidth = studio.layout.quizSidebarWidth;
  const gridTemplateColumns =
    !studio.layout.isCompactViewport && studio.layout.quizSidebarOpen
      ? `${leftWidth}px minmax(0, 1fr)`
      : 'minmax(0, 1fr)';

  return (
    <div
      className="flex-1 grid overflow-hidden relative"
      style={{ gridTemplateColumns }}
    >
      {studio.layout.isCompactViewport && studio.layout.quizSidebarOpen && (
        <button
          type="button"
          className="absolute inset-0 bg-scrim border-none p-0 m-0 z-30 cursor-pointer"
          aria-label="Close quiz list"
          onClick={() => {
            studio.layout.quizSidebarOpen = false;
          }}
        />
      )}

      {studio.layout.quizSidebarOpen && (
        <div
          className={`flex flex-col min-h-0 min-w-0 ${
            studio.layout.isCompactViewport
              ? 'overflow-hidden absolute top-0 bottom-0 left-0 w-[min(290px,85vw)] z-40 shadow-[var(--shadow-drawer)]'
              : 'relative'
          }`}
        >
          <QuizSidebar />
          {!studio.layout.isCompactViewport && (
            <PanelResizeHandle
              side="left"
              width={leftWidth}
              minWidth={PANEL_WIDTH_CONFIGS.quizLeft.minWidth}
              maxWidth={PANEL_WIDTH_CONFIGS.quizLeft.maxWidth}
              label="Resize quiz sidebar"
              onResize={(nextWidth) => studio.layout.setPanelWidth('quizLeft', nextWidth)}
              onReset={() => studio.layout.resetPanelWidth('quizLeft')}
            />
          )}
        </div>
      )}

      <QuizRunner />
    </div>
  );
});

export default QuizWorkspace;
