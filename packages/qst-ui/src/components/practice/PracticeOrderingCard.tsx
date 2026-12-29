import { useState, type DragEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import PracticeSolution from './PracticeSolution';
import type { PracticeResultState } from '../../stores/types';
import type { quiz } from '../../models';

interface PracticeOrderingCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  result: PracticeResultState | null;
}

const PracticeOrderingCard = observer(function PracticeOrderingCard({
  card,
  answer,
  checked,
  result
}: PracticeOrderingCardProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  function handleDragStart(idx: number, e: DragEvent<HTMLDivElement>) {
    if (checked) return;
    setDraggedIndex(idx);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(idx));
    }
  }

  function handleDragOver(idx: number, e: DragEvent<HTMLDivElement>) {
    if (draggedIndex === null || checked) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (dragOverIndex !== idx) {
      setDragOverIndex(idx);
    }
  }

  function handleDragEnter(idx: number) {
    if (draggedIndex === null || checked) return;
    setDragOverIndex(idx);
  }

  function handleDragLeave(idx: number) {
    if (dragOverIndex === idx) {
      setDragOverIndex(null);
    }
  }

  function handleDrop(targetIdx: number, e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (draggedIndex === null || checked) return;
    if (draggedIndex !== targetIdx) {
      const items = [...(answer.items || [])];
      const [moved] = items.splice(draggedIndex, 1);
      items.splice(targetIdx, 0, moved);
      answer.items = items;
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  function handleDragEnd() {
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  const items: string[] = answer.items || [];

  return (
    <div className="flex flex-col gap-1.5">
      {card.top_label && (
        <div className="text-[9px] font-bold uppercase text-dim tracking-[0.5px]">
          ▲ {card.top_label}
        </div>
      )}

      <div
        className="flex flex-col gap-[5px]"
        role="list"
        onDragOver={(e) => e.preventDefault()}
      >
        {items.map((item, idx) => {
          const isDragged = draggedIndex === idx;
          const isOver = dragOverIndex === idx && draggedIndex !== idx;
          const isSpotCorrect =
            checked && !result?.gaveUp && card.items ? card.items[idx] === item : null;

          return (
            <div
              key={`${item}-${idx}`}
              className={`group flex items-center gap-2 bg-card border px-2.5 py-[7px] rounded text-[11px] select-none transition-[background,border-color,box-shadow,transform] duration-100 ${
                checked
                  ? 'cursor-default border-border'
                  : isDragged
                    ? 'opacity-35 border-dashed border-accent cursor-grabbing'
                    : isOver
                      ? 'border-accent bg-selection shadow-[0_0_0_1px_var(--color-accent)] scale-[1.01] cursor-grab'
                      : 'border-border cursor-grab active:cursor-grabbing hover:border-border-focus hover:bg-card-hover'
              }`}
              draggable={!checked}
              role="listitem"
              onDragStart={(e) => handleDragStart(idx, e)}
              onDragOver={(e) => handleDragOver(idx, e)}
              onDragEnter={() => handleDragEnter(idx)}
              onDragLeave={() => handleDragLeave(idx)}
              onDrop={(e) => handleDrop(idx, e)}
              onDragEnd={handleDragEnd}
            >
              {!checked && (
                <span
                  className="flex items-center justify-center text-dim shrink-0 group-hover:text-muted"
                  title="Drag card to correct spot"
                >
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
                    <circle cx="5" cy="3.5" r="1.5" />
                    <circle cx="11" cy="3.5" r="1.5" />
                    <circle cx="5" cy="8" r="1.5" />
                    <circle cx="11" cy="8" r="1.5" />
                    <circle cx="5" cy="12.5" r="1.5" />
                    <circle cx="11" cy="12.5" r="1.5" />
                  </svg>
                </span>
              )}
              <span className="text-dim text-[10px] font-bold w-3.5 shrink-0 font-mono">
                {idx + 1}.
              </span>
              <span
                className="flex-1 leading-[1.4] qst-inline-md"
                dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(item, true) }}
              />
              {isSpotCorrect !== null && (
                <span
                  className={`text-[11px] font-bold px-[5px] py-px rounded-[3px] border ${
                    isSpotCorrect
                      ? 'text-status-success bg-status-success/10 border-status-success/20'
                      : 'text-status-error bg-status-error/10 border-status-error/20'
                  }`}
                >
                  {isSpotCorrect ? '✓' : '✗'}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {card.bottom_label && (
        <div className="text-[9px] font-bold uppercase text-dim tracking-[0.5px]">
          ▼ {card.bottom_label}
        </div>
      )}

      {checked && result && !result.isCorrect && card.items && (
        <div className="mt-1.5 px-2.5 py-2 bg-surface border border-border rounded flex flex-col gap-1">
          <span className="field-label">Correct Sequence:</span>
          <ol className="m-0 pl-5 list-decimal text-[11px] text-muted">
            {card.items.map((solItem, i) => (
              <li
                key={`${solItem}-${i}`}
                className="my-0.5 qst-inline-md"
                dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(solItem, true) }}
              />
            ))}
          </ol>
        </div>
      )}

      <PracticeSolution source={card.solution} checked={checked} />
    </div>
  );
});

export default PracticeOrderingCard;
