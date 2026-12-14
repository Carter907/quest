import { observer } from 'mobx-react-lite';
import { studio } from '../../state';

const StatusBar = observer(function StatusBar() {
  return (
    <footer className="h-7 bg-surface border-t border-border flex justify-between items-center px-3 text-[11px] text-dim shrink-0 select-none">
      <div className="flex items-center gap-2 overflow-hidden text-ellipsis whitespace-nowrap">
        <span className="text-muted">{studio.statusMessage}</span>
      </div>

      <div className="hidden sm:flex items-center gap-2 shrink-0">
        {studio.graph && (
          studio.workspaceMode === 'curriculums' ? (
            <>
              <span className="text-muted">
                <strong className="text-main font-semibold">{studio.curriculums.length}</strong> Curriculums
              </span>
              {studio.selectedCurriculum && (
                <>
                  <span className="text-border">•</span>
                  <span className="text-muted">
                    <strong className="text-main font-semibold">
                      {studio.selectedCurriculum.progress.completed}/{studio.selectedCurriculum.progress.total}
                    </strong>{' '}
                    Completed ({studio.selectedCurriculum.progress.percent}%)
                  </span>
                </>
              )}
              {studio.selectedCurriculumUnit && (
                <>
                  <span className="text-border">•</span>
                  <span className="text-muted">
                    Unit:{' '}
                    <strong className="text-main font-semibold">
                      {studio.selectedCurriculumUnit.title}
                    </strong>
                  </span>
                </>
              )}
            </>
          ) : studio.workspaceMode === 'quizzes' ? (
            <>
              <span className="text-muted">
                <strong className="text-main font-semibold">{studio.standaloneQuizzes.length}</strong> Quizzes
              </span>
              {studio.selectedQuiz && (
                <>
                  <span className="text-border">•</span>
                  <span className="text-muted">
                    <strong className="text-main font-semibold">{studio.selectedQuiz.items.length}</strong> Questions ({studio.selectedQuiz.id})
                  </span>
                </>
              )}
            </>
          ) : (
            <>
              <span className="text-muted">
                <strong className="text-main font-semibold">{studio.graph.guides.length}</strong> Guides
              </span>
              <span className="text-border">•</span>
              <span className="text-muted">
                <strong className="text-main font-semibold">{studio.quizItems.length}</strong> Questions ({studio.selectedGuideId || 'none'})
              </span>
              {studio.startLine !== null && (
                <>
                  <span className="text-border">•</span>
                  <span className="text-muted">
                    Lines <strong className="text-main font-semibold">{studio.getActiveSegment()}</strong>
                  </span>
                </>
              )}
            </>
          )
        )}
      </div>
    </footer>
  );
});

export default StatusBar;
