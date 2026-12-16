import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { renderMarkdownWithLatex } from '../../markdown';
import PracticeChoiceCard from '../practice/PracticeChoiceCard';
import PracticeBlankCard from '../practice/PracticeBlankCard';
import PracticeNumericalCard from '../practice/PracticeNumericalCard';
import PracticeMathCard from '../practice/PracticeMathCard';
import PracticeSpellingCard from '../practice/PracticeSpellingCard';
import PracticeMatchingCard from '../practice/PracticeMatchingCard';
import PracticeOrderingCard from '../practice/PracticeOrderingCard';
import PracticeEssayCard from '../practice/PracticeEssayCard';

const QuizRunner = observer(function QuizRunner() {
  function guideExists(guideId: string): boolean {
    return Boolean(studio.graph?.guides.some((g) => g.id === guideId));
  }

  const filterPillClass = (active: boolean) =>
    `border rounded text-[11px] px-2.5 py-1 cursor-pointer transition-all duration-100 ${
      active
        ? 'bg-accent text-dark border-accent font-semibold'
        : 'bg-transparent border-border text-dim font-medium hover:text-main hover:border-border-focus'
    }`;

  if (studio.standaloneQuizzesError) {
    return (
      <main className="flex-1 h-full overflow-y-auto bg-primary flex flex-col">
        <div className="flex-1 flex justify-center items-center p-6 text-dim text-xs">
          <div className="max-w-[560px] w-full bg-surface border border-border rounded-[6px] p-[22px] flex flex-col gap-3">
            <h3 className="m-0 text-[15px] text-main font-semibold">
              Failed to Load Standalone Quizzes
            </h3>
            <p className="m-0 text-[11px] text-danger font-mono leading-[1.5]">
              {studio.standaloneQuizzesError}
            </p>
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void studio.reloadStandaloneQuizzes()}
              >
                Reload Quizzes
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (studio.standaloneQuizzes.length === 0) {
    return (
      <main className="flex-1 h-full overflow-y-auto bg-primary flex flex-col">
        <div className="flex-1 flex justify-center items-center p-6 text-dim text-xs">
          <div className="max-w-[560px] w-full bg-surface border border-border rounded-[6px] p-[22px] flex flex-col gap-3">
            <h3 className="m-0 text-[15px] text-main font-semibold">
              No Standalone Quizzes Available
            </h3>
            <p className="m-0 text-xs text-muted leading-[1.5]">
              This knowledge graph does not include any standalone quizzes yet. Switch back to
              Graph mode to study guides and practice line-anchored questions.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => studio.setWorkspaceMode('graph')}
              >
                Back to Graph
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!studio.selectedQuiz) {
    return (
      <main className="flex-1 h-full overflow-y-auto bg-primary flex flex-col">
        <div className="flex-1 flex justify-center items-center p-6 text-dim text-xs">
          <p className="m-0">Select a standalone quiz from the left sidebar to begin.</p>
        </div>
      </main>
    );
  }

  const quiz = studio.selectedQuiz;

  if (studio.quizStage === 'overview') {
    const totalItems = quiz.items.length;
    const masteredCount = studio.getQuizMasteredCount();
    const allCount = studio.getFilteredQuizItems('all').length;
    const unseenCount = studio.getFilteredQuizItems('unseen').length;
    const reviewCount = studio.getFilteredQuizItems('needs_review').length;
    const selectedCount = studio.getFilteredQuizItems(studio.quizFilter).length;

    return (
      <main className="flex-1 h-full overflow-y-auto bg-primary flex flex-col">
        <div className="flex-1 w-full max-w-[700px] mx-auto px-6 pt-7 pb-10 flex flex-col justify-start">
          <div className="bg-surface border border-border rounded-[6px] px-6 py-[22px] flex flex-col gap-4">
            <div className="flex justify-between items-start gap-3">
              <div className="flex flex-col gap-1.5 min-w-0">
                {quiz.folder_path && (
                  <div
                    className="text-[10px] font-mono text-dim tracking-[0.2px] whitespace-nowrap overflow-hidden text-ellipsis"
                    title={quiz.folder_path}
                  >
                    {quiz.folder_path.split('/').join(' / ')}
                  </div>
                )}
                <h2 className="m-0 text-lg font-semibold text-main">{quiz.title}</h2>
                {quiz.description && (
                  <div
                    className="text-[12.5px] text-muted leading-[1.5] qst-prose"
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdownWithLatex(quiz.description)
                    }}
                  />
                )}
              </div>
              <span className="text-[10px] font-semibold text-muted bg-card border border-border px-2 py-[3px] rounded shrink-0">
                {totalItems} questions
              </span>
            </div>

            {totalItems > 0 && (
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center">
                  <span className="field-label">Mastery</span>
                  <span className="text-[11px] text-muted font-mono">
                    {masteredCount} / {totalItems} correct
                  </span>
                </div>
                <div className="mastery-track">
                  <div
                    className="mastery-fill"
                    style={{ width: `${Math.round((masteredCount / totalItems) * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {((quiz.tags && quiz.tags.length > 0) ||
              (quiz.related_guides && quiz.related_guides.length > 0)) && (
              <div className="flex flex-col gap-2 pt-3 border-t border-border-subtle">
                {quiz.tags && quiz.tags.length > 0 && (
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="field-label">Tags</span>
                    {quiz.tags.map((tag) => (
                      <span key={tag} className="meta-chip">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {quiz.related_guides && quiz.related_guides.length > 0 && (
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="field-label">Reference Guides</span>
                    {quiz.related_guides.map((gid) => {
                      const exists = guideExists(gid);
                      return (
                        <button
                          key={gid}
                          type="button"
                          className={`meta-chip ${
                            exists ? 'clickable-chip' : 'opacity-45 cursor-not-allowed'
                          }`}
                          disabled={!exists}
                          onClick={() => void studio.jumpToRelatedGuide(gid)}
                          title={
                            exists
                              ? `Open guide "${gid}" in Graph mode`
                              : `Guide "${gid}" not found in workspace`
                          }
                        >
                          {gid} {exists ? '→' : '(missing)'}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-3 border-t border-border-subtle">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="field-label">Questions</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={filterPillClass(studio.quizFilter === 'all')}
                    onClick={() => {
                      studio.quizFilter = 'all';
                    }}
                  >
                    All ({allCount})
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.quizFilter === 'unseen')}
                    onClick={() => {
                      studio.quizFilter = 'unseen';
                    }}
                  >
                    Unseen ({unseenCount})
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.quizFilter === 'needs_review')}
                    onClick={() => {
                      studio.quizFilter = 'needs_review';
                    }}
                  >
                    Needs Review ({reviewCount})
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="field-label">Order</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={filterPillClass(!studio.quizShuffled)}
                    onClick={() => {
                      studio.quizShuffled = false;
                    }}
                  >
                    Sequential
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.quizShuffled)}
                    onClick={() => {
                      studio.quizShuffled = true;
                    }}
                  >
                    Shuffled
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-1.5">
              <button
                type="button"
                className="btn btn-primary w-full h-9 text-[12.5px]"
                disabled={selectedCount === 0}
                onClick={() => studio.startQuizRun()}
              >
                {selectedCount === 0
                  ? 'No Matching Questions'
                  : `Start Quiz (${selectedCount} question${selectedCount === 1 ? '' : 's'})`}
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (studio.quizStage === 'running') {
    const card = studio.quizDeck[studio.quizIndex];
    const total = studio.quizDeck.length;
    const pct = total > 0 ? Math.round(((studio.quizIndex + 1) / total) * 100) : 0;

    return (
      <main className="flex-1 h-full overflow-y-auto bg-primary flex flex-col">
        <div className="flex-1 w-full max-w-[700px] mx-auto px-6 pt-7 pb-10 flex flex-col justify-start">
          {card && (() => {
            const qType = card.type || 'multiple_choice';
            return (
              <div className="flex flex-col gap-3">
                {/* Slim Distraction-Free Runner Header */}
                <div className="flex justify-between items-center gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-[11.5px] font-semibold text-muted">
                      Question {studio.quizIndex + 1} of {total}
                    </span>
                    <span className="text-[9px] font-bold uppercase bg-surface border border-border px-1.5 py-0.5 rounded-[3px] text-dim tracking-[0.4px]">
                      {qType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {studio.quizSessionScore.total > 0 && (
                      <span className="bg-surface border border-border px-[7px] py-0.5 rounded-[3px] text-[10.5px] font-semibold text-main">
                        Score: {studio.quizSessionScore.correct}/{studio.quizSessionScore.total}
                      </span>
                    )}
                    <button
                      type="button"
                      className="bg-transparent border border-border rounded px-[9px] py-[3px] text-[11px] font-medium text-muted cursor-pointer transition-all duration-100 hover:border-border-focus hover:text-main hover:bg-surface"
                      onClick={() => studio.exitQuizRun()}
                      title="Exit back to quiz overview"
                    >
                      Exit
                    </button>
                  </div>
                </div>

                <div className="w-full h-[3px] bg-border rounded-[2px] overflow-hidden">
                  <div
                    className="h-full bg-accent transition-[width] duration-200 ease-out"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Focused Question Card */}
                <div className="bg-surface border border-border rounded-[6px] px-6 py-[22px] flex flex-col gap-4">
                  {card.title && (
                    <h3 className="m-0 text-[15px] font-semibold text-main">{card.title}</h3>
                  )}

                  <div
                    className="text-sm leading-[1.65] qst-prose"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(card.prompt) }}
                  />

                  <div className="flex flex-col gap-2">
                    {(qType === 'multiple_choice' ||
                      qType === 'true_false' ||
                      qType === 'multiple_answers') && (
                      <PracticeChoiceCard
                        card={card}
                        qType={qType}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                      />
                    )}
                    {qType === 'fill_in_the_blank' && (
                      <PracticeBlankCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                        result={studio.quizResult}
                        onSubmit={() => void studio.submitQuizAnswer()}
                      />
                    )}
                    {qType === 'numerical' && (
                      <PracticeNumericalCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                        result={studio.quizResult}
                        onSubmit={() => void studio.submitQuizAnswer()}
                      />
                    )}
                    {qType === 'math_expression' && (
                      <PracticeMathCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                        result={studio.quizResult}
                        onSubmit={() => void studio.submitQuizAnswer()}
                      />
                    )}
                    {qType === 'spelling' && (
                      <PracticeSpellingCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                        result={studio.quizResult}
                        onSubmit={() => void studio.submitQuizAnswer()}
                      />
                    )}
                    {qType === 'matching' && (
                      <PracticeMatchingCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                      />
                    )}
                    {qType === 'ordering' && (
                      <PracticeOrderingCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                        result={studio.quizResult}
                      />
                    )}
                    {qType === 'essay' && (
                      <PracticeEssayCard
                        card={card}
                        answer={studio.quizAnswer}
                        checked={studio.quizChecked}
                        onSelfGrade={(understood) => void studio.selfGradeQuizEssay(understood)}
                      />
                    )}
                  </div>

                  {studio.quizResult && (
                    <div
                      className={`px-3 py-2.5 rounded flex flex-col gap-1 border ${
                        studio.quizResult.isCorrect
                          ? 'bg-status-success/[0.12] border-status-success/40 text-status-success'
                          : 'bg-status-error/[0.12] border-status-error/40 text-status-error'
                      }`}
                    >
                      <div className="font-bold text-[11px] uppercase tracking-[0.5px]">
                        {studio.quizResult.isCorrect ? 'Correct' : 'Incorrect'}
                      </div>
                      {studio.quizResult.feedback && (
                        <div
                          className="text-xs text-main qst-prose [&_p:first-child]:mt-0 [&_p:last-child]:mb-0"
                          dangerouslySetInnerHTML={{
                            __html: renderMarkdownWithLatex(studio.quizResult.feedback, false)
                          }}
                        />
                      )}
                    </div>
                  )}

                  <div className="pt-1">
                    {!studio.quizChecked ? (
                      qType === 'essay' ? (
                        !studio.quizAnswer.revealed && (
                          <div className="flex gap-2">
                            {studio.quizIndex > 0 && (
                              <button
                                type="button"
                                className="btn btn-secondary h-9 px-3.5 text-xs"
                                onClick={() => studio.prevQuizCard()}
                              >
                                ← Previous
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-primary flex-1 h-9 text-xs"
                              onClick={() => {
                                studio.quizAnswer.revealed = true;
                              }}
                            >
                              Reveal Solution &amp; Self-Grade
                            </button>
                          </div>
                        )
                      ) : (
                        <div className="flex gap-2">
                          {studio.quizIndex > 0 && (
                            <button
                              type="button"
                              className="btn btn-secondary h-9 px-3.5 text-xs"
                              onClick={() => studio.prevQuizCard()}
                            >
                              ← Previous
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-primary flex-1 h-9 text-xs"
                            onClick={() => void studio.submitQuizAnswer()}
                          >
                            Check Answer
                          </button>
                        </div>
                      )
                    ) : (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          className="btn btn-secondary h-9 px-3.5 text-xs"
                          disabled={studio.quizIndex === 0}
                          onClick={() => studio.prevQuizCard()}
                        >
                          ← Previous
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary flex-1 h-9 text-xs"
                          onClick={() => {
                            if (studio.quizIndex < total - 1) {
                              studio.nextQuizCard();
                            } else {
                              studio.finishQuizRun();
                            }
                          }}
                        >
                          {studio.quizIndex < total - 1 ? 'Next Question →' : 'Finish Quiz'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </main>
    );
  }

  // Stage 3: Quiz Completion Summary
  const totalAnswered = studio.quizSessionScore.total;
  const correctAnswered = studio.quizSessionScore.correct;
  const pct = totalAnswered > 0 ? Math.round((correctAnswered / totalAnswered) * 100) : 0;
  const missedCount = studio.quizMissedIds.length;

  return (
    <main className="flex-1 h-full overflow-y-auto bg-primary flex flex-col">
      <div className="flex-1 w-full max-w-[700px] mx-auto px-6 pt-7 pb-10 flex flex-col justify-start">
        <div className="bg-surface border border-border rounded-[6px] px-6 py-[22px] flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.6px] text-dim">
              Quiz Complete
            </span>
            <h2 className="m-0 text-lg font-semibold text-main">{quiz.title}</h2>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-card border border-border rounded-[5px] px-3 py-3.5 flex flex-col items-center gap-1">
              <span className="text-xl font-bold text-main font-mono">
                {correctAnswered}/{totalAnswered}
              </span>
              <span className="text-[10px] uppercase tracking-[0.5px] text-dim font-semibold">
                Score
              </span>
            </div>
            <div className="bg-card border border-border rounded-[5px] px-3 py-3.5 flex flex-col items-center gap-1">
              <span className="text-xl font-bold text-main font-mono">{pct}%</span>
              <span className="text-[10px] uppercase tracking-[0.5px] text-dim font-semibold">
                Accuracy
              </span>
            </div>
            <div className="bg-card border border-border rounded-[5px] px-3 py-3.5 flex flex-col items-center gap-1">
              <span className="text-xl font-bold text-main font-mono">{missedCount}</span>
              <span className="text-[10px] uppercase tracking-[0.5px] text-dim font-semibold">
                Missed
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {missedCount > 0 && (
              <button
                type="button"
                className="btn btn-primary flex-1 min-w-[140px] h-9 text-xs"
                onClick={() => studio.retryMissedQuestions()}
              >
                Retry Missed ({missedCount})
              </button>
            )}
            <button
              type="button"
              className={`btn ${missedCount === 0 ? 'btn-primary' : 'btn-secondary'} flex-1 min-w-[140px] h-9 text-xs`}
              onClick={() => studio.restartQuizRun()}
            >
              Restart Quiz
            </button>
            <button
              type="button"
              className="btn btn-secondary flex-1 min-w-[140px] h-9 text-xs"
              onClick={() => studio.exitQuizRun()}
            >
              Back to Overview
            </button>
          </div>
        </div>
      </div>
    </main>
  );
});

export default QuizRunner;
