import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';

const StatusBar = observer(function StatusBar({
  rightExtraSlot
}: {
  rightExtraSlot?: ReactNode;
}) {
  const studio = useQstStore();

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
                  <strong className="text-main font-semibold">
                    {studio.curriculum.curriculums.length}
                  </strong>{' '}
                  Curriculums
                </span>
                {studio.curriculum.selectedCurriculum && (
                  <>
                    <span className="text-border">•</span>
                    <span className="text-muted">
                      <strong className="text-main font-semibold">
                        {studio.curriculum.selectedCurriculum.progress.completed}/
                        {studio.curriculum.selectedCurriculum.progress.total}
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
                  <strong className="text-main font-semibold">
                    {studio.quiz.standaloneQuizzes.length}
                  </strong>{' '}
                  Quizzes
                </span>
                {studio.quiz.selectedQuiz && (
                  <>
                    <span className="text-border">•</span>
                    <span className="text-muted">
                      <strong className="text-main font-semibold">
                        {studio.quiz.selectedQuiz.items.length}
                      </strong>{' '}
                      Questions ({studio.quiz.selectedQuiz.id})
                    </span>
                  </>
                )}
              </>
            ) : (
              <>
                <span className="text-muted">
                  <strong className="text-main font-semibold">{studio.graph.guides.length}</strong>{' '}
                  Guides
                </span>
                <span className="text-border">•</span>
                <span className="text-muted">
                  <strong className="text-main font-semibold">{studio.quizItems.length}</strong>{' '}
                  Questions ({studio.selectedGuideId || 'none'})
                </span>
                {studio.selectedRanges.length > 0 && (
                  <>
                    <span className="text-border">•</span>
                    <span className="text-muted">
                      Lines{' '}
                      <strong className="text-main font-semibold">{studio.getActiveSegment()}</strong>
                    </span>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {rightExtraSlot}
      </div>
    </footer>
  );
});

export default StatusBar;
