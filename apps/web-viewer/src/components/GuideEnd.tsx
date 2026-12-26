import { observer } from 'mobx-react-lite';
import { studio } from '../state';

/** What to do after reading a guide: practice it, or see where it fits. */
const GuideEnd = observer(function GuideEnd() {
  const { layout, practice, quizItems, selectedGuideId } = studio;
  const total = quizItems.length;
  const records = quizItems.map((item) => practice.practiceHistory[item.id]);
  const attempted = records.some((record) => record?.attempts > 0);
  const correct = records.filter((record) => record?.last_correct).length;
  const running = practice.practiceStage === 'running';

  function openPractice() {
    // Reopen a session in progress as it is, so its answers aren't lost.
    void (running
      ? practice.openPracticeTab()
      : practice.openPracticeTab('guide', selectedGuideId, { forceOverview: true }));
  }

  function openMap() {
    // The map moves to a guide it hasn't just shown, so this brings the guide back into view
    // even if the map was last panned away from it.
    layout.metroMapLastSelectedGuideId = null;
    layout.setGraphCenterView('map');
  }

  return (
    <div className="max-w-(--reader-measure) mt-10 pt-5 pb-10 border-t border-border flex flex-wrap items-center gap-x-4 gap-y-2">
      {total > 0 && (
        <>
          <button type="button" className="btn btn-primary" onClick={openPractice}>
            {running
              ? 'Continue practice'
              : `Practice ${total} ${total === 1 ? 'question' : 'questions'}`}
          </button>
          {!running && attempted && (
            <span className="text-xs text-muted">
              {correct} of {total} correct so far
            </span>
          )}
        </>
      )}
      <button type="button" className="btn btn-secondary" onClick={openMap}>
        Open map
      </button>
    </div>
  );
});

export default GuideEnd;
