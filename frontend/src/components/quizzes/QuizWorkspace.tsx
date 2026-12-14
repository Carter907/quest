import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import QuizSidebar from './QuizSidebar';
import QuizRunner from './QuizRunner';

const QuizWorkspace = observer(function QuizWorkspace() {
  const gridCols =
    !studio.isCompactViewport && studio.quizSidebarOpen
      ? 'grid-cols-[260px_1fr]'
      : 'grid-cols-1';

  return (
    <div className={`flex-1 grid overflow-hidden relative ${gridCols}`}>
      {studio.isCompactViewport && studio.quizSidebarOpen && (
        <button
          type="button"
          className="absolute inset-0 bg-[var(--scrim-bg)] border-none p-0 m-0 z-30 cursor-pointer"
          aria-label="Close quiz list"
          onClick={() => {
            studio.quizSidebarOpen = false;
          }}
        />
      )}

      {studio.quizSidebarOpen && (
        <div
          className={`flex flex-col overflow-hidden min-h-0 ${
            studio.isCompactViewport
              ? 'absolute top-0 bottom-0 left-0 w-[min(290px,85vw)] z-40 shadow-[var(--shadow-drawer)]'
              : ''
          }`}
        >
          <QuizSidebar />
        </div>
      )}

      <QuizRunner />
    </div>
  );
});

export default QuizWorkspace;
