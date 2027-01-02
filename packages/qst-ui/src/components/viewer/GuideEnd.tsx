import { observer } from 'mobx-react-lite';
import { summarizePractice } from '../../stores/viewer/practiceProgress';
import { guidePracticeLabel, openGuideOnMap, openGuidePractice } from '../guide/guideActions';
import { useViewer } from './useViewer';

/** What to do after reading a guide: practice it, or see where it fits. */
const GuideEnd = observer(function GuideEnd() {
  const studio = useViewer();
  const { practice, quizItems } = studio;
  const { total, attempted, correct } = summarizePractice(quizItems, practice.practiceHistory);
  const running = practice.practiceStage === 'running';

  return (
    <div className="max-w-(--reader-measure) mt-10 pt-5 pb-[calc(40px+var(--corner-space))] border-t border-border flex flex-wrap items-center gap-x-4 gap-y-2">
      {total > 0 && (
        <>
          <button type="button" className="btn btn-primary" onClick={() => openGuidePractice(studio)}>
            {guidePracticeLabel(studio)}
          </button>
          {!running && attempted > 0 && (
            <span className="text-xs text-muted">
              {correct} of {total} correct so far
            </span>
          )}
        </>
      )}
      <button type="button" className="btn btn-secondary" onClick={() => openGuideOnMap(studio)}>
        Open map
      </button>
    </div>
  );
});

export default GuideEnd;
