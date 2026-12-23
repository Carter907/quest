import { observer } from 'mobx-react-lite';
import { studio } from '../../state';

const StatusBar = observer(function StatusBar() {
  const val = studio.validationResult;
  const errCount = val?.error_count || 0;
  const warnCount = val?.warning_count || 0;

  return (
    <footer className="h-7 bg-surface border-t border-border flex justify-between items-center px-3 text-[11px] text-dim shrink-0 select-none">
      <div className="flex items-center gap-2 overflow-hidden text-ellipsis whitespace-nowrap">
        <span className="text-muted">{studio.statusMessage}</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {studio.graph && (
          <div className="hidden sm:flex items-center gap-2">
            {studio.workspaceMode === 'curriculums' ? (
              <>
                <span className="text-muted">
                  <strong className="text-main font-semibold">{studio.curriculum.curriculums.length}</strong> Curriculums
                </span>
                {studio.curriculum.selectedCurriculum && (
                  <>
                    <span className="text-border">•</span>
                    <span className="text-muted">
                      <strong className="text-main font-semibold">
                        {studio.curriculum.selectedCurriculum.progress.completed}/{studio.curriculum.selectedCurriculum.progress.total}
                      </strong>{' '}
                      Completed ({studio.curriculum.selectedCurriculum.progress.percent}%)
                    </span>
                  </>
                )}
                {studio.curriculum.selectedCurriculumUnit && (
                  <>
                    <span className="text-border">•</span>
                    <span className="text-muted">
                      Unit:{' '}
                      <strong className="text-main font-semibold">
                        {studio.curriculum.selectedCurriculumUnit.title}
                      </strong>
                    </span>
                  </>
                )}
              </>
            ) : studio.workspaceMode === 'quizzes' ? (
              <>
                <span className="text-muted">
                  <strong className="text-main font-semibold">{studio.quiz.standaloneQuizzes.length}</strong> Quizzes
                </span>
                {studio.quiz.selectedQuiz && (
                  <>
                    <span className="text-border">•</span>
                    <span className="text-muted">
                      <strong className="text-main font-semibold">{studio.quiz.selectedQuiz.items.length}</strong> Questions ({studio.quiz.selectedQuiz.id})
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
            )}
          </div>
        )}

        {studio.graph && val && (
          <>
            <span className="hidden sm:inline text-border">•</span>
            <button
              type="button"
              className={`bg-transparent border-0 border-b border-transparent px-1.5 py-0.5 rounded-none text-[11px] font-mono inline-flex items-center gap-1 transition-colors cursor-pointer hover:bg-tint hover:border-border-focus ${
                errCount > 0
                  ? 'text-status-error font-semibold'
                  : warnCount > 0
                    ? 'text-status-warn font-medium'
                    : 'text-dim hover:text-main'
              }`}
              onClick={() => studio.openHealthDrawer(errCount > 0 || warnCount > 0 ? 'issues' : 'stats')}
              title="Open Graph Validation & Statistics"
            >
              {errCount > 0 ? (
                <>
                  <span>✕</span>
                  <span>
                    {errCount} error{errCount === 1 ? '' : 's'}
                    {warnCount > 0 ? ` · ${warnCount} warn` : ''}
                  </span>
                </>
              ) : warnCount > 0 ? (
                <>
                  <span>▲</span>
                  <span>
                    {warnCount} warning{warnCount === 1 ? '' : 's'}
                  </span>
                </>
              ) : (
                <>
                  <span>✓</span>
                  <span>Valid</span>
                </>
              )}
            </button>
          </>
        )}
      </div>
    </footer>
  );
});

export default StatusBar;
