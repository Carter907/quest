import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import type { quiz } from '../../../wailsjs/go/models';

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
  return (
    <div className="flex flex-col gap-2">
      <textarea
        className="w-full bg-card border border-border rounded px-2 py-1.5 text-[11px] text-main resize-y leading-[1.4] focus:outline-none focus:border-border-focus"
        rows={4}
        placeholder="Write your answer or thoughts before revealing the solution..."
        value={answer.responseText || ''}
        onChange={(e) => {
          answer.responseText = e.target.value;
        }}
        disabled={Boolean(answer.revealed)}
      />
      {answer.revealed && (
        <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-1.5">
          <span className="field-label">Reference Solution / Rubric:</span>
          <div
            className="qst-prose"
            dangerouslySetInnerHTML={{
              __html: renderMarkdownWithLatex(
                card.solution || '(No reference solution provided by author)'
              )
            }}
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
