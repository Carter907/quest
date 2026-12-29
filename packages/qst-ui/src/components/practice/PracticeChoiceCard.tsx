import { observer } from 'mobx-react-lite';
import MarkdownView from '../shared/MarkdownView';
import PracticeSolution from './PracticeSolution';
import type { quiz } from '../../models';

interface PracticeChoiceCardProps {
  card: quiz.QuizItemDTO;
  qType: string;
  answer: Record<string, any>;
  checked: boolean;
}

const PracticeChoiceCard = observer(function PracticeChoiceCard({
  card,
  qType,
  answer,
  checked
}: PracticeChoiceCardProps) {
  const choices: quiz.QuizChoiceDTO[] = answer.choices || card.choices || [];

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function getChoiceClasses(isSelected: boolean, isCorrectChoice: boolean): string {
    const base =
      'practice-choice-btn w-full text-left border rounded px-2.5 py-2 text-[11px] text-main cursor-pointer flex items-start gap-2 transition-all duration-100 disabled:cursor-default';
    if (checked) {
      if (isCorrectChoice) return `${base} border-status-success bg-status-success/[0.12]`;
      if (isSelected) return `${base} border-status-error bg-status-error/[0.12]`;
      return `${base} bg-card border-border`;
    }
    if (isSelected) {
      return `${base} border-accent bg-selection`;
    }
    return `${base} bg-card border-border hover:enabled:border-border-focus hover:enabled:bg-card-hover`;
  }

  return (
    <div className="flex flex-col gap-1.5">
      {qType === 'multiple_answers'
        ? choices.map((ch) => {
            const selectedList: string[] = answer.selectedIds || [];
            const isSelected = selectedList.includes(ch.id);
            const isMistake = checked && isSelected !== ch.correct;
            return (
              <button
                key={ch.id}
                type="button"
                className={getChoiceClasses(isSelected, ch.correct)}
                disabled={checked}
                onClick={() => {
                  if (isSelected) {
                    answer.selectedIds = selectedList.filter((id) => id !== ch.id);
                  } else {
                    answer.selectedIds = [...selectedList, ch.id];
                  }
                  clearValidation();
                }}
              >
                <span className="text-[11px] font-mono text-dim shrink-0">
                  {isSelected ? '[✓]' : '[ ]'}
                </span>
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <MarkdownView source={ch.text} className="qst-prose qst-prose-compact" />
                  {isMistake && ch.feedback && (
                    <div className="text-muted">
                      <MarkdownView source={ch.feedback} className="qst-prose qst-prose-compact" />
                    </div>
                  )}
                </div>
              </button>
            );
          })
        : choices.map((ch) => {
            const isSelected = answer.choiceId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                className={getChoiceClasses(isSelected, ch.correct)}
                disabled={checked}
                onClick={() => {
                  answer.choiceId = ch.id;
                  clearValidation();
                }}
              >
                <span className="text-[11px] font-mono text-dim shrink-0">
                  {isSelected ? '●' : '○'}
                </span>
                <MarkdownView
                  source={ch.text}
                  className="flex-1 min-w-0 qst-prose qst-prose-compact"
                />
              </button>
            );
          })}
      {!checked && answer.validationError && (
        <div className="text-[11px] text-status-warn bg-status-warn/[0.12] border border-status-warn/35 rounded px-2 py-[5px]">
          {answer.validationError}
        </div>
      )}
      <PracticeSolution source={card.solution} checked={checked} />
    </div>
  );
});

export default PracticeChoiceCard;
