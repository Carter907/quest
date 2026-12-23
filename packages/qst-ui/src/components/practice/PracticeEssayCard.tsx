import { observer } from 'mobx-react-lite';
import { useQstContext } from '../../backend';
import MarkdownView from '../shared/MarkdownView';
import type { quiz } from '../../models';

interface PracticeEssayCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  onSelfGrade: (understood: boolean) => void;
}

const PracticeEssayCard = observer(function PracticeEssayCard({
  card,
  answer,
  checked,
  onSelfGrade
}: PracticeEssayCardProps) {
  const { renderEssayDictationSlot } = useQstContext();

  const handleTranscript = (transcript: string) => {
    const trimmed = transcript.trim();
    if (!trimmed) return;
    const prev = String(answer.responseText || '').trimEnd();
    answer.responseText = prev ? `${prev}\n${trimmed}` : trimmed;
  };

  return (
    <div className="flex flex-col gap-2">
      {renderEssayDictationSlot?.({
        cardId: card.id,
        disabled: Boolean(answer.revealed),
        onTranscript: handleTranscript
      })}
      <textarea
        className="w-full bg-card border border-border rounded px-2.5 py-2 text-xs text-main resize-y leading-[1.45] focus:outline-none focus:border-border-focus"
        rows={4}
        placeholder={
          renderEssayDictationSlot
            ? 'Write or dictate your answer before revealing the solution...'
            : 'Write your answer or thoughts before revealing the solution...'
        }
        value={answer.responseText || ''}
        onChange={(e) => {
          answer.responseText = e.target.value;
        }}
        disabled={Boolean(answer.revealed)}
      />
      {answer.revealed && (
        <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-1.5">
          <span className="field-label">Reference Solution / Rubric:</span>
          <MarkdownView
            source={card.solution || '(No reference solution provided by author)'}
            className="qst-prose"
          />
          {!checked && (
            <div className="flex gap-1.5 mt-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSelfGrade(true)}
              >
                Understood (Mark Correct)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSelfGrade(false)}
              >
                Needs Review
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default PracticeEssayCard;
