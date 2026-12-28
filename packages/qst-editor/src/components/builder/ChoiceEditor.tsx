import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';

const ChoiceEditor = observer(function ChoiceEditor() {
  const studio = useStudio();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center">
        <span className="field-label">Answer Choices</span>
        {studio.builder.itemType !== 'true_false' && (
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => studio.builder.addChoice()}
          >
            + Option
          </button>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        {studio.builder.itemChoices.map((choice, idx) => (
          <div
            key={choice.id}
            className={`bg-card border rounded-[3px] px-2 py-1.5 flex flex-col gap-[5px] transition-colors duration-100 ${
              choice.correct ? 'border-accent' : 'border-border'
            }`}
          >
            <div className="flex justify-between items-center">
              {studio.builder.itemType === 'multiple_answers' ? (
                <label className="flex items-center gap-[5px] text-[10px] text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={choice.correct}
                    onChange={() => studio.builder.toggleMultipleAnswerCorrect(idx)}
                  />
                  <span>
                    {choice.correct ? 'Correct Answer' : 'Distractor'} ({choice.id})
                  </span>
                </label>
              ) : (
                <label className="flex items-center gap-[5px] text-[10px] text-muted cursor-pointer">
                  <input
                    type="radio"
                    name="correct_choice"
                    checked={choice.correct}
                    onChange={() => studio.builder.setCorrectChoice(idx)}
                  />
                  <span>
                    {choice.correct ? 'Correct Answer' : 'Distractor'} ({choice.id})
                  </span>
                </label>
              )}

              {studio.builder.itemType !== 'true_false' && (
                <button
                  type="button"
                  className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px enabled:hover:text-status-error disabled:opacity-40 disabled:cursor-not-allowed"
                  disabled={studio.builder.itemChoices.length <= 2}
                  onClick={() => studio.builder.removeChoice(idx)}
                  title="Remove choice"
                >
                  Remove
                </button>
              )}
            </div>

            <input
              type="text"
              value={choice.text}
              onChange={(e) => {
                choice.text = e.target.value;
              }}
              className="w-full bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus disabled:opacity-60"
              placeholder="Option text..."
              disabled={studio.builder.itemType === 'true_false'}
            />
            <input
              type="text"
              value={choice.feedback}
              onChange={(e) => {
                choice.feedback = e.target.value;
              }}
              className="w-full bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[10px] text-muted focus:outline-none focus:border-border-focus"
              placeholder="Diagnostic feedback (optional)..."
            />
          </div>
        ))}
      </div>
    </div>
  );
});

export default ChoiceEditor;
