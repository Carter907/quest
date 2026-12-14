import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import type { quiz } from '../../../wailsjs/go/models';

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
                }}
              >
                <span className="text-[11px] font-mono text-dim shrink-0">
                  {isSelected ? '[✓]' : '[ ]'}
                </span>
                <span
                  className="flex-1 leading-[1.4] qst-inline-md"
                  dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(ch.text, true) }}
                />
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
                }}
              >
                <span className="text-[11px] font-mono text-dim shrink-0">
                  {isSelected ? '●' : '○'}
                </span>
                <span
                  className="flex-1 leading-[1.4] qst-inline-md"
                  dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(ch.text, true) }}
                />
              </button>
            );
          })}
    </div>
  );
});

export default PracticeChoiceCard;
