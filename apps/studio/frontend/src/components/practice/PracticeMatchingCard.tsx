import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import RichOptionSelect from './RichOptionSelect';
import type { quiz } from '../../../wailsjs/go/models';

interface PracticeMatchingCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
}

function getAvailableMatchingTargets(item: quiz.QuizItemDTO): string[] {
  const set = new Set<string>();
  if (item.pairs) {
    for (const p of item.pairs) {
      if (p.target) set.add(p.target);
    }
  }
  if (item.distractors) {
    for (const d of item.distractors) {
      if (d) set.add(d);
    }
  }
  return Array.from(set);
}

const PracticeMatchingCard = observer(function PracticeMatchingCard({
  card,
  answer,
  checked
}: PracticeMatchingCardProps) {
  const targets: string[] = answer.targets || getAvailableMatchingTargets(card);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="field-label">Match each prompt to its target:</span>
      {(card.pairs || []).map((pair, idx) => (
        <div
          key={`${pair.prompt}-${idx}`}
          className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 bg-card border border-border px-2 py-1.5 rounded"
        >
          <span
            className="text-[11px] font-medium qst-inline-md"
            dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(pair.prompt, true) }}
          />
          <span className="text-dim">→</span>
          <RichOptionSelect
            value={(answer.pairs && answer.pairs[pair.prompt]) || ''}
            onChange={(val) => {
              if (!answer.pairs) answer.pairs = {};
              answer.pairs[pair.prompt] = val;
            }}
            options={targets}
            placeholder="Choose match..."
            disabled={checked}
          />
        </div>
      ))}
    </div>
  );
});

export default PracticeMatchingCard;
