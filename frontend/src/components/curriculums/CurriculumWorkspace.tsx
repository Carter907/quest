import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import CurriculumSidebar from './CurriculumSidebar';
import CurriculumView from './CurriculumView';
import CurriculumInspector from './CurriculumInspector';

const CurriculumWorkspace = observer(function CurriculumWorkspace() {
  const showSidebar = studio.curriculumSidebarOpen;
  const showInspector = studio.curriculumInspectorOpen;

  let gridCols = 'grid-cols-1';
  if (!studio.isCompactViewport) {
    if (showSidebar && showInspector) {
      gridCols = 'grid-cols-[260px_1fr_320px]';
    } else if (showSidebar && !showInspector) {
      gridCols = 'grid-cols-[260px_1fr]';
    } else if (!showSidebar && showInspector) {
      gridCols = 'grid-cols-[1fr_320px]';
    }
  }

  return (
    <div className={`flex-1 grid overflow-hidden relative ${gridCols}`}>
      {studio.isCompactViewport && (showSidebar || showInspector) && (
        <button
          type="button"
          className="absolute inset-0 bg-black/55 border-none p-0 m-0 z-30 cursor-pointer"
          aria-label="Close panel"
          onClick={() => studio.closeMobileDrawers()}
        />
      )}

      {showSidebar && (
        <div
          className={`flex flex-col overflow-hidden min-h-0 ${
            studio.isCompactViewport
              ? 'absolute top-0 bottom-0 left-0 w-[min(290px,85vw)] z-40 shadow-[0_12px_32px_rgba(0,0,0,0.75)]'
              : ''
          }`}
        >
          <CurriculumSidebar />
        </div>
      )}

      <CurriculumView />

      {showInspector && (
        <div
          className={`flex flex-col overflow-hidden min-h-0 ${
            studio.isCompactViewport
              ? 'absolute top-0 bottom-0 right-0 w-[min(360px,90vw)] z-40 shadow-[0_12px_32px_rgba(0,0,0,0.75)]'
              : ''
          }`}
        >
          <CurriculumInspector />
        </div>
      )}
    </div>
  );
});

export default CurriculumWorkspace;
