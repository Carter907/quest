import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import { readerSegmentLabel } from '../../stores/segments';
import MarkdownView from '../shared/MarkdownView';
import PracticeChoiceCard from './PracticeChoiceCard';
import PracticeBlankCard from './PracticeBlankCard';
import PracticeNumericalCard from './PracticeNumericalCard';
import PracticeMathCard from './PracticeMathCard';
import PracticeSpellingCard from './PracticeSpellingCard';
import PracticeMatchingCard from './PracticeMatchingCard';
import PracticeOrderingCard from './PracticeOrderingCard';
import PracticeEssayCard from './PracticeEssayCard';

function getScopeSummaryLabel(
  scope: string,
  anchorGuideId: string,
  tourName: string
): string {
  switch (scope) {
    case 'guide':
      return anchorGuideId ? `Guide: ${anchorGuideId}` : 'Guide Practice';
    case 'subtree':
      return anchorGuideId ? `Subtree: ${anchorGuideId}` : 'Subtree Practice';
    case 'learning_path':
      return anchorGuideId ? `Path → ${anchorGuideId}` : 'Learning Path';
    case 'tour':
      return tourName ? `Tour: ${tourName}` : 'Tour Practice';
    case 'graph':
    default:
      return 'Whole Graph';
  }
}

const PracticeRunner = observer(function PracticeRunner() {
  const studio = useQstStore();
  const scopeSummaryLabel = getScopeSummaryLabel(
    studio.practice.practiceScope,
    studio.practice.practiceAnchorGuideId,
    studio.practice.practiceTourName
  );
  if (studio.practice.practiceStage === 'overview') {
    const totalItems = studio.practice.practicePool.length;
    const masteredCount = studio.practice.getPracticeMasteredCount();
    const allCount = studio.practice.getFilteredPracticeItems('all').length;
    const unseenCount = studio.practice.getFilteredPracticeItems('unseen').length;
    const reviewCount = studio.practice.getFilteredPracticeItems('needs_review').length;
    const selectedCount = studio.practice.getFilteredPracticeItems(studio.practice.practiceFilter).length;

    const scopeBtnClass = (active: boolean) =>
      `editorial-tab editorial-tab-sm flex-1 px-1.5 text-[10.5px] ${active ? 'is-active' : ''}`;

    const filterPillClass = (active: boolean) =>
      `flex-1 min-w-fit bg-transparent border-0 border-b-2 rounded-none text-[10.5px] px-[7px] py-[5px] cursor-pointer text-center transition-all duration-130 ${
        active
          ? 'border-b-accent bg-selection text-main font-semibold'
          : 'border-b-border text-dim font-medium hover:text-main hover:border-b-border-focus hover:bg-tint'
      }`;

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="px-2.5 py-2 border-b border-border bg-card flex flex-col gap-1.5 shrink-0">
          <div className="editorial-tab-group w-full">
            <button
              type="button"
              className={scopeBtnClass(studio.practice.practiceScope === 'guide')}
              onClick={() => void studio.practice.setPracticeScope('guide')}
              title="Practice questions in the anchored guide"
            >
              Guide
            </button>
            <button
              type="button"
              className={scopeBtnClass(studio.practice.practiceScope === 'subtree')}
              onClick={() => void studio.practice.setPracticeScope('subtree')}
              title="Practice recursive sub-guides bottom-up to this guide"
            >
              Subtree
            </button>
            <button
              type="button"
              className={scopeBtnClass(studio.practice.practiceScope === 'learning_path')}
              onClick={() => void studio.practice.setPracticeScope('learning_path')}
              title="Practice upstream prerequisites in topological order to this guide"
            >
              Path
            </button>
            {studio.graph?.tours && studio.graph.tours.length > 0 && (
              <button
                type="button"
                className={scopeBtnClass(studio.practice.practiceScope === 'tour')}
                onClick={() => void studio.practice.setPracticeScope('tour')}
                title="Practice guides along a manifest tour"
              >
                Tour
              </button>
            )}
            <button
              type="button"
              className={scopeBtnClass(studio.practice.practiceScope === 'graph')}
              onClick={() => void studio.practice.setPracticeScope('graph')}
              title="Practice all questions across the entire knowledge graph"
            >
              Graph
            </button>
          </div>

          {(studio.practice.practiceScope === 'guide' ||
            studio.practice.practiceScope === 'subtree' ||
            studio.practice.practiceScope === 'learning_path') &&
            studio.practice.practiceAnchorGuideId && (
              <div
                className="text-[10px] font-mono text-muted whitespace-nowrap overflow-hidden text-ellipsis"
                title={scopeSummaryLabel}
              >
                {scopeSummaryLabel}
              </div>
            )}

          {studio.practice.practiceScope === 'tour' && studio.graph?.tours && studio.graph.tours.length > 0 && (
            <select
              className="input-field py-1 text-[11px]"
              value={studio.practice.practiceTourName}
              onChange={(e) => void studio.practice.selectPracticeTour(e.currentTarget.value)}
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
            <div className="flex flex-wrap gap-1 pt-0.5" aria-label="Filter by scope level">
              <button
                type="button"
                className={`bg-transparent border-0 border-b-2 rounded-none font-mono text-[9.5px] uppercase tracking-[0.04em] px-1.5 py-0.5 cursor-pointer transition-all duration-130 ${
                  studio.practice.practiceFilterScopes.length === 0
                    ? 'border-b-accent bg-selection text-main font-semibold'
                    : 'border-b-transparent text-dim hover:text-main hover:border-b-border-focus'
                }`}
                onClick={() => void studio.practice.clearPracticeScopeFilters()}
              >
                All
              </button>
              {studio.graph.scopes.map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={`bg-transparent border-0 border-b-2 rounded-none font-mono text-[9.5px] uppercase tracking-[0.04em] px-1.5 py-0.5 cursor-pointer transition-all duration-130 ${
                    studio.practice.practiceFilterScopes.includes(sc)
                      ? 'border-b-accent bg-selection text-main font-semibold'
                      : 'border-b-transparent text-dim hover:text-main hover:border-b-border-focus'
                  }`}
                  onClick={() => void studio.practice.togglePracticeScopeFilter(sc)}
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
              {studio.practice.practiceFilterScopes.length > 0
                ? 'No questions match the selected scope filters.'
                : 'No questions found in this scope.'}
            </p>
            {studio.practice.practiceFilterScopes.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void studio.practice.clearPracticeScopeFilters()}
              >
                Clear Scope Filters
              </button>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-3.5">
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
                    className={filterPillClass(studio.practice.practiceFilter === 'all')}
                    onClick={() => {
                      studio.practice.practiceFilter = 'all';
                    }}
                  >
                    All ({allCount})
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practice.practiceFilter === 'unseen')}
                    onClick={() => {
                      studio.practice.practiceFilter = 'unseen';
                    }}
                  >
                    Unseen ({unseenCount})
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practice.practiceFilter === 'needs_review')}
                    onClick={() => {
                      studio.practice.practiceFilter = 'needs_review';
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
                    className={filterPillClass(!studio.practice.practiceShuffled)}
                    onClick={() => {
                      studio.practice.practiceShuffled = false;
                    }}
                  >
                    Sequential
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practice.practiceShuffled)}
                    onClick={() => {
                      studio.practice.practiceShuffled = true;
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
                    className={filterPillClass(studio.practice.practiceAnchorTiming === 'after_check')}
                    onClick={() => studio.practice.setPracticeAnchorTiming('after_check')}
                    title="Hide source line highlight until you check your answer (or click Peek Source)"
                  >
                    After Check
                  </button>
                  <button
                    type="button"
                    className={filterPillClass(studio.practice.practiceAnchorTiming === 'always')}
                    onClick={() => studio.practice.setPracticeAnchorTiming('always')}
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
                onClick={() => void studio.practice.startPracticeRun()}
              >
                {selectedCount === 0
                  ? 'No Matching Questions'
                  : `Start Practice (${selectedCount} question${selectedCount === 1 ? '' : 's'})`}
              </button>
              {selectedCount === 0 && studio.practice.practiceFilter !== 'all' && (
                <button
                  type="button"
                  className="bg-transparent border-none text-muted text-[10px] underline cursor-pointer px-1 py-0.5 hover:text-main"
                  onClick={() => {
                    studio.practice.practiceFilter = 'all';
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

  if (studio.practice.practiceStage === 'running') {
    const card = studio.practice.practiceDeck[studio.practice.practiceIndex];
    const total = studio.practice.practiceDeck.length;
    const pct = total > 0 ? Math.round(((studio.practice.practiceIndex + 1) / total) * 100) : 0;

    if (!card) {
      return <div className="flex flex-col h-full overflow-hidden" />;
    }

    const qType = card.type || 'multiple_choice';
    const anchorHidden =
      studio.practice.practiceAnchorTiming === 'after_check' &&
      !studio.practice.practiceChecked &&
      !studio.practice.practiceSourcePeeked;

    return (
      <div className="flex flex-col h-full overflow-hidden">
        <div className="px-2.5 pt-2 pb-1.5 border-b border-border bg-card flex flex-col gap-[7px] shrink-0">
          <div className="flex justify-between items-center gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[10.5px] font-semibold text-muted whitespace-nowrap">
                Q {studio.practice.practiceIndex + 1}/{total}
              </span>
              <span className="text-[8px] font-bold uppercase bg-surface border border-border px-[5px] py-px rounded-[2px] text-dim whitespace-nowrap overflow-hidden text-ellipsis">
                {qType.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              {studio.practice.practiceSessionScore.total > 0 && (
                <span className="bg-surface border border-border px-[5px] py-px rounded-[3px] text-[10px] font-semibold text-main font-mono">
                  {studio.practice.practiceSessionScore.correct}/{studio.practice.practiceSessionScore.total}
                </span>
              )}
              <button
                type="button"
                className="bg-transparent border border-border rounded-[3px] px-[7px] py-0.5 text-[10px] font-medium text-muted cursor-pointer transition-all duration-100 hover:border-border-focus hover:text-main hover:bg-surface"
                onClick={() => void studio.practice.exitPracticeRun()}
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

        <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-[11px]">
          <div className="flex items-center justify-between gap-1.5">
            {studio.practice.practiceScope !== 'guide' && card.guide_id && (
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
                onClick={() => void studio.practice.peekPracticeSource()}
                title="Reveal anchored passage in the Guide Viewer"
              >
                Peek Source
              </button>
            ) : (card.segment || card.guide_id) ? (
              <button
                type="button"
                className="ml-auto min-w-0 max-w-full truncate bg-transparent border border-border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-medium font-mono text-dim cursor-pointer transition-all duration-100 hover:border-border-focus hover:text-main hover:bg-card"
                onClick={() => void studio.practice.syncPracticeCardAnchor(true)}
                title="Focus anchored lines in the Guide Viewer"
              >
                {card.segment ? readerSegmentLabel(card.segment, 'Lines ') : 'Show Source'}
              </button>
            ) : null}
          </div>

          {card.title && <h4 className="m-0 text-[13px] font-semibold text-main">{card.title}</h4>}

          <MarkdownView
            source={card.prompt}
            className="text-[12.5px] leading-[1.55] qst-prose"
          />

          <div className="flex flex-col gap-2">
            {(qType === 'multiple_choice' ||
              qType === 'true_false' ||
              qType === 'multiple_answers') && (
              <PracticeChoiceCard
                card={card}
                qType={qType}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
              />
            )}
            {qType === 'fill_in_the_blank' && (
              <PracticeBlankCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
                result={studio.practice.practiceResult}
                onSubmit={() => void studio.practice.submitPracticeAnswer()}
              />
            )}
            {qType === 'numerical' && (
              <PracticeNumericalCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
                result={studio.practice.practiceResult}
                onSubmit={() => void studio.practice.submitPracticeAnswer()}
              />
            )}
            {qType === 'math_expression' && (
              <PracticeMathCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
                result={studio.practice.practiceResult}
                onSubmit={() => void studio.practice.submitPracticeAnswer()}
              />
            )}
            {qType === 'spelling' && (
              <PracticeSpellingCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
                result={studio.practice.practiceResult}
                onSubmit={() => void studio.practice.submitPracticeAnswer()}
              />
            )}
            {qType === 'matching' && (
              <PracticeMatchingCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
              />
            )}
            {qType === 'ordering' && (
              <PracticeOrderingCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
                result={studio.practice.practiceResult}
              />
            )}
            {qType === 'essay' && (
              <PracticeEssayCard
                card={card}
                answer={studio.practice.practiceAnswer}
                checked={studio.practice.practiceChecked}
                onSelfGrade={(understood) => void studio.practice.selfGradeEssay(understood)}
              />
            )}
          </div>

          {studio.practice.practiceResult && (
            <div
              className={`px-2.5 py-2 rounded flex flex-col gap-1 border ${
                studio.practice.practiceResult.gaveUp
                  ? 'bg-card border-border text-muted'
                  : studio.practice.practiceResult.isCorrect
                    ? 'bg-status-success/[0.12] border-status-success/40 text-status-success'
                    : 'bg-status-error/[0.12] border-status-error/40 text-status-error'
              }`}
            >
              <div className="font-bold text-[11px] uppercase tracking-[0.5px]">
                {studio.practice.practiceResult.gaveUp
                  ? 'Marked for review'
                  : studio.practice.practiceResult.isCorrect
                    ? 'Correct'
                    : 'Incorrect'}
              </div>
              {studio.practice.practiceResult.feedback && (
                <MarkdownView
                  source={studio.practice.practiceResult.feedback}
                  className="text-[11px] text-main qst-prose [&_p:first-child]:mt-0 [&_p:last-child]:mb-0"
                />
              )}
            </div>
          )}

          <div className="mt-auto pt-2">
            {!studio.practice.practiceChecked ? (
              qType === 'essay' ? (
                !studio.practice.practiceAnswer.revealed && (
                  <div className="flex gap-1.5">
                    {studio.practice.practiceIndex > 0 && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void studio.practice.prevPracticeCard()}
                      >
                        ← Prev
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary flex-1 h-[30px] text-[11.5px]"
                      onClick={() => {
                        studio.practice.practiceAnswer.revealed = true;
                      }}
                    >
                      Reveal Solution &amp; Self-Grade
                    </button>
                  </div>
                )
              ) : (
                <div className="flex gap-1.5">
                  {studio.practice.practiceIndex > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void studio.practice.prevPracticeCard()}
                    >
                      ← Prev
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => void studio.practice.giveUpPracticeCard()}
                  >
                    I don&apos;t know
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary flex-1 h-[30px] text-[11.5px]"
                    onClick={() => void studio.practice.submitPracticeAnswer()}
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
                  disabled={studio.practice.practiceIndex === 0}
                  onClick={() => void studio.practice.prevPracticeCard()}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn btn-primary flex-1 h-[30px] text-[11.5px]"
                  onClick={() => {
                    if (studio.practice.practiceIndex < total - 1) {
                      void studio.practice.nextPracticeCard();
                    } else {
                      studio.practice.finishPracticeRun();
                    }
                  }}
                >
                  {studio.practice.practiceIndex < total - 1 ? 'Next Question →' : 'Finish Practice'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Stage 3: Completion Summary
  const totalAnswered = studio.practice.practiceSessionScore.total;
  const correctAnswered = studio.practice.practiceSessionScore.correct;
  const pct = totalAnswered > 0 ? Math.round((correctAnswered / totalAnswered) * 100) : 0;
  const missedItems = studio.practice.getPracticeMissedItems();
  const missedCount = missedItems.length;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-3.5">
        <div className="flex flex-col gap-[3px]">
          <span className="text-[9px] font-bold uppercase tracking-[0.6px] text-dim">
            Practice Complete
          </span>
          <h3
            className="m-0 text-sm font-semibold text-main whitespace-nowrap overflow-hidden text-ellipsis"
            title={scopeSummaryLabel}
          >
            {scopeSummaryLabel}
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
                  onClick={() => void studio.practice.jumpToPracticeCardSource(item)}
                  title={`Open ${item.guide_id} ${item.segment ? `(${readerSegmentLabel(item.segment, 'Lines ')})` : ''} in reader`}
                >
                  <div className="flex justify-between items-center gap-1.5">
                    <span className="text-[11px] font-medium text-main whitespace-nowrap overflow-hidden text-ellipsis">
                      {item.title || item.id}
                    </span>
                    {item.segment && (
                      <span className="text-[9px] text-dim font-mono shrink-0">
                        {readerSegmentLabel(item.segment, 'L')}
                      </span>
                    )}
                  </div>
                  {studio.practice.practiceScope !== 'guide' && item.guide_id && (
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
              onClick={() => void studio.practice.retryMissedPracticeQuestions()}
            >
              Retry Missed ({missedCount})
            </button>
          )}
          <button
            type="button"
            className={`btn ${missedCount === 0 ? 'btn-primary' : 'btn-secondary'} w-full mt-0`}
            onClick={() => void studio.practice.restartPracticeRun()}
          >
            Restart Practice
          </button>
          <button
            type="button"
            className="btn btn-secondary w-full mt-0"
            onClick={() => void studio.practice.exitPracticeRun()}
          >
            Back to Overview
          </button>
        </div>
      </div>
    </div>
  );
});

export default PracticeRunner;
