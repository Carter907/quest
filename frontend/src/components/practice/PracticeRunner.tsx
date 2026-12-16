import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { renderMarkdownWithLatex } from '../../markdown';
import PracticeChoiceCard from './PracticeChoiceCard';
import PracticeBlankCard from './PracticeBlankCard';
import PracticeNumericalCard from './PracticeNumericalCard';
import PracticeMathCard from './PracticeMathCard';
import PracticeSpellingCard from './PracticeSpellingCard';
import PracticeMatchingCard from './PracticeMatchingCard';
import PracticeOrderingCard from './PracticeOrderingCard';
import PracticeEssayCard from './PracticeEssayCard';

function getScopeSummaryLabel(): string {
  switch (studio.practiceScope) {
    case 'guide':
      return studio.practiceAnchorGuideId
        ? `Guide: ${studio.practiceAnchorGuideId}`
        : 'Guide Practice';
    case 'subtree':
      return studio.practiceAnchorGuideId
        ? `Subtree: ${studio.practiceAnchorGuideId}`
        : 'Subtree Practice';
    case 'learning_path':
      return studio.practiceAnchorGuideId
        ? `Path → ${studio.practiceAnchorGuideId}`
        : 'Learning Path';
    case 'tour':
      return studio.practiceTourName ? `Tour: ${studio.practiceTourName}` : 'Tour Practice';
    case 'graph':
      return 'Whole Graph';
  }
}

const PracticeRunner = observer(function PracticeRunner() {
  if (studio.practiceStage === 'overview') {
    const totalItems = studio.practicePool.length;
    const masteredCount = studio.getPracticeMasteredCount();
    const allCount = studio.getFilteredPracticeItems('all').length;
    const unseenCount = studio.getFilteredPracticeItems('unseen').length;
    const reviewCount = studio.getFilteredPracticeItems('needs_review').length;
    const selectedCount = studio.getFilteredPracticeItems(studio.practiceFilter).length;

    const scopeBtnClass = (active: boolean) =>
      `flex-1 border-none px-[5px] py-1 text-[10px] cursor-pointer rounded-[3px] transition-all duration-100 ${
        active
          ? 'bg-accent text-dark font-semibold'
          : 'bg-transparent text-dim font-medium hover:text-main'
      }`;

    const filterPillClass = (active: boolean) =>
      `flex-1 min-w-fit border rounded text-[10px] px-[7px] py-[5px] cursor-pointer text-center transition-all duration-100 ${
        active
          ? 'bg-accent text-dark border-accent font-semibold'
          : 'bg-card border-border text-dim font-medium hover:text-main hover:border-border-focus'
      }`;

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="px-2.5 py-2 border-b border-border bg-card flex flex-col gap-1.5 shrink-0">
          <div className="flex bg-surface border border-border rounded p-0.5">
            <button
              type="button"
              className={scopeBtnClass(studio.practiceScope === 'guide')}
              onClick={() => void studio.setPracticeScope('guide')}
              title="Practice questions in the anchored guide"
            >
              Guide
            </button>
            <button
              type="button"
              className={scopeBtnClass(studio.practiceScope === 'subtree')}
              onClick={() => void studio.setPracticeScope('subtree')}
              title="Practice recursive sub-guides bottom-up to this guide"
            >
              Subtree
            </button>
            <button
              type="button"
              className={scopeBtnClass(studio.practiceScope === 'learning_path')}
              onClick={() => void studio.setPracticeScope('learning_path')}
              title="Practice upstream prerequisites in topological order to this guide"
            >
              Path
            </button>
            {studio.graph?.tours && studio.graph.tours.length > 0 && (
              <button
                type="button"
                className={scopeBtnClass(studio.practiceScope === 'tour')}
                onClick={() => void studio.setPracticeScope('tour')}
                title="Practice guides along a manifest tour"
              >
                Tour
              </button>
            )}
            <button
              type="button"
              className={scopeBtnClass(studio.practiceScope === 'graph')}
              onClick={() => void studio.setPracticeScope('graph')}
              title="Practice all questions across the entire knowledge graph"
            >
              Graph
            </button>
          </div>

          {(studio.practiceScope === 'guide' ||
            studio.practiceScope === 'subtree' ||
            studio.practiceScope === 'learning_path') &&
            studio.practiceAnchorGuideId && (
              <div
                className="text-[10px] text-muted font-medium whitespace-nowrap overflow-hidden text-ellipsis"
                title={getScopeSummaryLabel()}
              >
                {getScopeSummaryLabel()}
              </div>
            )}

          {studio.practiceScope === 'tour' && studio.graph?.tours && studio.graph.tours.length > 0 && (
            <select
              className="w-full bg-surface border border-border rounded px-1.5 py-1 text-[11px] text-main focus:outline-none focus:border-border-focus"
              value={studio.practiceTourName}
              onChange={(e) => void studio.selectPracticeTour(e.currentTarget.value)}
              aria-label="Select tour"
            >
              {studio.graph.tours.map((tour) => (
                <option key={tour.name} value={tour.name}>
                  {tour.name} ({tour.guides.length})
                </option>
              ))}
            </select>
          )}

          {studio.graph?.scopes && studio.graph.scopes.length > 0 && (
            <div className="flex flex-wrap gap-[3px]" aria-label="Filter by scope level">
              <button
                type="button"
                className={`border rounded-[3px] text-[9px] capitalize px-[5px] py-px cursor-pointer transition-all duration-100 ${
                  studio.practiceFilterScopes.length === 0
                    ? 'bg-accent text-dark border-accent font-semibold'
                    : 'bg-transparent border-border text-dim hover:text-main hover:border-border-focus'
                }`}
                onClick={() => void studio.clearPracticeScopeFilters()}
              >
                All
              </button>
              {studio.graph.scopes.map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`border rounded-[3px] text-[9px] capitalize px-[5px] py-px cursor-pointer transition-all duration-100 ${
                    studio.practiceFilterScopes.includes(sc)
                      ? 'bg-accent text-dark border-accent font-semibold'
                      : 'bg-transparent border-border text-dim hover:text-main hover:border-border-focus'
                  }`}
                  onClick={() => void studio.togglePracticeScopeFilter(sc)}
                  title={`Toggle ${sc} scope filter`}
                >
                  {sc}
                </button>
              ))}
            </div>
          )}
        </div>

        {totalItems === 0 ? (
          <div className="flex-1 flex flex-col justify-center items-center p-5 text-center gap-2.5 text-dim text-xs">
            <p className="m-0">
              {studio.practiceFilterScopes.length > 0
                ? 'No questions match the selected scope filters.'
                : 'No questions found in this scope.'}
            </p>
            {studio.practiceFilterScopes.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void studio.clearPracticeScopeFilters()}
              >
                Clear Scope Filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3.5">
            <div className="flex flex-col gap-[5px] bg-card border border-border rounded-[5px] px-2.5 py-[9px]">
              <div className="flex justify-between items-center">
                <span className="field-label">Mastery</span>
                <span className="text-[10px] text-muted font-mono">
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

            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Questions</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={filterPillClass(studio.practiceFilter === 'all')}
                    onClick={() => {
                      studio.practiceFilter = 'all';
                    }}
                  >
                    All ({allCount})
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practiceFilter === 'unseen')}
                    onClick={() => {
                      studio.practiceFilter = 'unseen';
                    }}
                  >
                    Unseen ({unseenCount})
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practiceFilter === 'needs_review')}
                    onClick={() => {
                      studio.practiceFilter = 'needs_review';
                    }}
                  >
                    Review ({reviewCount})
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Order</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={filterPillClass(!studio.practiceShuffled)}
                    onClick={() => {
                      studio.practiceShuffled = false;
                    }}
                  >
                    Sequential
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practiceShuffled)}
                    onClick={() => {
                      studio.practiceShuffled = true;
                    }}
                  >
                    Shuffled
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Source Anchor</span>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    className={filterPillClass(studio.practiceAnchorTiming === 'after_check')}
                    onClick={() => studio.setPracticeAnchorTiming('after_check')}
                    title="Hide source line highlight until you check your answer (or click Peek Source)"
                  >
                    After Check
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practiceAnchorTiming === 'always')}
                    onClick={() => studio.setPracticeAnchorTiming('always')}
                    title="Always jump and highlight source lines when each card loads"
                  >
                    Always Show
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-auto pt-1.5 flex flex-col gap-1.5 items-center">
              <button
                type="button"
                className="btn btn-primary w-full h-[34px] text-xs"
                disabled={selectedCount === 0}
                onClick={() => void studio.startPracticeRun()}
              >
                {selectedCount === 0
                  ? 'No Matching Questions'
                  : `Start Practice (${selectedCount} question${selectedCount === 1 ? '' : 's'})`}
              </button>
              {selectedCount === 0 && studio.practiceFilter !== 'all' && (
                <button
                  type="button"
                  className="bg-transparent border-none text-muted text-[10px] underline cursor-pointer px-1 py-0.5 hover:text-main"
                  onClick={() => {
                    studio.practiceFilter = 'all';
                  }}
                >
                  Show all {allCount} questions
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (studio.practiceStage === 'running') {
    const card = studio.practiceDeck[studio.practiceIndex];
    const total = studio.practiceDeck.length;
    const pct = total > 0 ? Math.round(((studio.practiceIndex + 1) / total) * 100) : 0;

    if (!card) {
      return <div className="flex flex-col h-full overflow-hidden" />;
    }

    const qType = card.type || 'multiple_choice';
    const anchorHidden =
      studio.practiceAnchorTiming === 'after_check' &&
      !studio.practiceChecked &&
      !studio.practiceSourcePeeked;

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="px-2.5 pt-2 pb-1.5 border-b border-border bg-card flex flex-col gap-[7px] shrink-0">
          <div className="flex justify-between items-center gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10.5px] font-semibold text-muted whitespace-nowrap">
                Q {studio.practiceIndex + 1}/{total}
              </span>
              <span className="text-[8px] font-bold uppercase bg-surface border border-border px-[5px] py-px rounded-[2px] text-dim whitespace-nowrap overflow-hidden text-ellipsis">
                {qType.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              {studio.practiceSessionScore.total > 0 && (
                <span className="bg-surface border border-border px-[5px] py-px rounded-[3px] text-[10px] font-semibold text-main font-mono">
                  {studio.practiceSessionScore.correct}/{studio.practiceSessionScore.total}
                </span>
              )}
              <button
                type="button"
                className="bg-transparent border border-border rounded-[3px] px-[7px] py-0.5 text-[10px] font-medium text-muted cursor-pointer transition-all duration-100 hover:border-border-focus hover:text-main hover:bg-surface"
                onClick={() => void studio.exitPracticeRun()}
                title="Exit back to practice setup"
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
        </div>

        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-[11px]">
          <div className="flex items-center justify-between gap-1.5">
            {studio.practiceScope !== 'guide' && card.guide_id && (
              <span
                className="text-[10px] text-muted bg-card border border-border px-1.5 py-px rounded-[3px] whitespace-nowrap overflow-hidden text-ellipsis min-w-0"
                title={`Source guide: ${card.guide_id}`}
              >
                {card.guide_id}
              </span>
            )}
            {anchorHidden ? (
              <button
                type="button"
                className="ml-auto bg-transparent border border-border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-medium text-muted cursor-pointer transition-all duration-100 whitespace-nowrap hover:border-border-focus hover:text-main hover:bg-card"
                onClick={() => void studio.peekPracticeSource()}
                title="Reveal anchored passage in the Guide Viewer"
              >
                Peek Source
              </button>
            ) : (card.segment || card.guide_id) ? (
              <button
                type="button"
                className="ml-auto bg-transparent border border-border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-medium font-mono text-dim cursor-pointer transition-all duration-100 whitespace-nowrap hover:border-border-focus hover:text-main hover:bg-card"
                onClick={() => void studio.syncPracticeCardAnchor(true)}
                title="Focus anchored lines in the Guide Viewer"
              >
                {card.segment ? `Lines ${card.segment}` : 'Show Source'}
              </button>
            ) : null}
          </div>

          {card.title && <h4 className="m-0 text-[13px] font-semibold text-main">{card.title}</h4>}

          <div
            className="text-[12.5px] leading-[1.55] qst-prose"
            dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(card.prompt) }}
          />

          <div className="flex flex-col gap-2">
            {(qType === 'multiple_choice' ||
              qType === 'true_false' ||
              qType === 'multiple_answers') && (
              <PracticeChoiceCard
                card={card}
                qType={qType}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
              />
            )}
            {qType === 'fill_in_the_blank' && (
              <PracticeBlankCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
                result={studio.practiceResult}
                onSubmit={() => void studio.submitPracticeAnswer()}
              />
            )}
            {qType === 'numerical' && (
              <PracticeNumericalCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
                result={studio.practiceResult}
                onSubmit={() => void studio.submitPracticeAnswer()}
              />
            )}
            {qType === 'math_expression' && (
              <PracticeMathCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
                result={studio.practiceResult}
                onSubmit={() => void studio.submitPracticeAnswer()}
              />
            )}
            {qType === 'spelling' && (
              <PracticeSpellingCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
                result={studio.practiceResult}
                onSubmit={() => void studio.submitPracticeAnswer()}
              />
            )}
            {qType === 'matching' && (
              <PracticeMatchingCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
              />
            )}
            {qType === 'ordering' && (
              <PracticeOrderingCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
                result={studio.practiceResult}
              />
            )}
            {qType === 'essay' && (
              <PracticeEssayCard
                card={card}
                answer={studio.practiceAnswer}
                checked={studio.practiceChecked}
                onSelfGrade={(understood) => void studio.selfGradeEssay(understood)}
              />
            )}
          </div>

          {studio.practiceResult && (
            <div
              className={`px-2.5 py-2 rounded flex flex-col gap-1 border ${
                studio.practiceResult.isCorrect
                  ? 'bg-status-success/[0.12] border-status-success/40 text-status-success'
                  : 'bg-status-error/[0.12] border-status-error/40 text-status-error'
              }`}
            >
              <div className="font-bold text-[11px] uppercase tracking-[0.5px]">
                {studio.practiceResult.isCorrect ? 'Correct' : 'Incorrect'}
              </div>
              {studio.practiceResult.feedback && (
                <div
                  className="text-[11px] text-main qst-prose [&_p:first-child]:mt-0 [&_p:last-child]:mb-0"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdownWithLatex(studio.practiceResult.feedback, false)
                  }}
                />
              )}
            </div>
          )}

          <div className="mt-auto pt-2">
            {!studio.practiceChecked ? (
              qType === 'essay' ? (
                !studio.practiceAnswer.revealed && (
                  <div className="flex gap-1.5">
                    {studio.practiceIndex > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void studio.prevPracticeCard()}
                      >
                        ← Prev
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary flex-1 h-[30px] text-[11.5px]"
                      onClick={() => {
                        studio.practiceAnswer.revealed = true;
                      }}
                    >
                      Reveal Solution &amp; Self-Grade
                    </button>
                  </div>
                )
              ) : (
                <div className="flex gap-1.5">
                  {studio.practiceIndex > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void studio.prevPracticeCard()}
                    >
                      ← Prev
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary flex-1 h-[30px] text-[11.5px]"
                    onClick={() => void studio.submitPracticeAnswer()}
                  >
                    Check Answer
                  </button>
                </div>
              )
            ) : (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={studio.practiceIndex === 0}
                  onClick={() => void studio.prevPracticeCard()}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn btn-primary flex-1 h-[30px] text-[11.5px]"
                  onClick={() => {
                    if (studio.practiceIndex < total - 1) {
                      void studio.nextPracticeCard();
                    } else {
                      studio.finishPracticeRun();
                    }
                  }}
                >
                  {studio.practiceIndex < total - 1 ? 'Next Question →' : 'Finish Practice'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Stage 3: Completion Summary
  const totalAnswered = studio.practiceSessionScore.total;
  const correctAnswered = studio.practiceSessionScore.correct;
  const pct = totalAnswered > 0 ? Math.round((correctAnswered / totalAnswered) * 100) : 0;
  const missedItems = studio.getPracticeMissedItems();
  const missedCount = missedItems.length;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3.5">
        <div className="flex flex-col gap-[3px]">
          <span className="text-[9px] font-bold uppercase tracking-[0.6px] text-dim">
            Practice Complete
          </span>
          <h3
            className="m-0 text-sm font-semibold text-main whitespace-nowrap overflow-hidden text-ellipsis"
            title={getScopeSummaryLabel()}
          >
            {getScopeSummaryLabel()}
          </h3>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="bg-card border border-border rounded-[5px] px-1.5 py-2.5 flex flex-col items-center gap-[3px]">
            <span className="text-base font-bold text-main font-mono">
              {correctAnswered}/{totalAnswered}
            </span>
            <span className="text-[9px] uppercase tracking-[0.5px] text-dim font-semibold">
              Score
            </span>
          </div>
          <div className="bg-card border border-border rounded-[5px] px-1.5 py-2.5 flex flex-col items-center gap-[3px]">
            <span className="text-base font-bold text-main font-mono">{pct}%</span>
            <span className="text-[9px] uppercase tracking-[0.5px] text-dim font-semibold">
              Accuracy
            </span>
          </div>
          <div className="bg-card border border-border rounded-[5px] px-1.5 py-2.5 flex flex-col items-center gap-[3px]">
            <span className="text-base font-bold text-main font-mono">{missedCount}</span>
            <span className="text-[9px] uppercase tracking-[0.5px] text-dim font-semibold">
              Missed
            </span>
          </div>
        </div>

        {missedCount > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center">
              <span className="field-label">Missed Questions ({missedCount})</span>
              <span className="text-[9px] text-dim">Click to inspect</span>
            </div>
            <div className="flex flex-col gap-1 max-h-[220px] overflow-y-auto">
              {missedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="w-full text-left bg-card border border-border rounded px-2 py-1.5 flex flex-col gap-0.5 cursor-pointer text-inherit transition-colors duration-100 hover:border-border-focus hover:bg-card-hover"
                  onClick={() => void studio.jumpToPracticeCardSource(item)}
                  title={`Open ${item.guide_id} ${item.segment ? `(Lines ${item.segment})` : ''} in reader`}
                >
                  <div className="flex justify-between items-center gap-1.5">
                    <span className="text-[11px] font-medium text-main whitespace-nowrap overflow-hidden text-ellipsis">
                      {item.title || item.id}
                    </span>
                    {item.segment && (
                      <span className="text-[9px] text-dim font-mono shrink-0">
                        L{item.segment}
                      </span>
                    )}
                  </div>
                  {studio.practiceScope !== 'guide' && item.guide_id && (
                    <span className="text-[9.5px] text-dim whitespace-nowrap overflow-hidden text-ellipsis">
                      {item.guide_id}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="mt-auto flex flex-col gap-1.5 pt-1">
          {missedCount > 0 && (
            <button
              type="button"
              className="btn btn-primary w-full mt-0"
              onClick={() => void studio.retryMissedPracticeQuestions()}
            >
              Retry Missed ({missedCount})
            </button>
          )}
          <button
            type="button"
            className={`btn ${missedCount === 0 ? 'btn-primary' : 'btn-secondary'} w-full mt-0`}
            onClick={() => void studio.restartPracticeRun()}
          >
            Restart Practice
          </button>
          <button
            type="button"
            className="btn btn-secondary w-full mt-0"
            onClick={() => void studio.exitPracticeRun()}
          >
            Back to Overview
          </button>
        </div>
      </div>
    </div>
  );
});

export default PracticeRunner;
