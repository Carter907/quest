import { type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import {
  buildSpellingMask,
  diffSpellingChars,
  type SpellingDiffTile
} from '../../stores/spellingGrading';
import type { PracticeResultState } from '../../stores/types';
import type { quiz } from '../../../wailsjs/go/models';

interface PracticeSpellingCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  result: PracticeResultState | null;
  onSubmit?: () => void;
}

interface TileGroupItem {
  char: string;
  revealed: boolean;
  diff?: SpellingDiffTile;
}

function splitIntoWordGroups(items: TileGroupItem[]): TileGroupItem[][] {
  const groups: TileGroupItem[][] = [];
  let current: TileGroupItem[] = [];
  for (const item of items) {
    if (/\s/.test(item.char)) {
      if (current.length > 0) {
        groups.push(current);
        current = [];
      }
    } else {
      current.push(item);
    }
  }
  if (current.length > 0) {
    groups.push(current);
  }
  return groups;
}

const PracticeSpellingCard = observer(function PracticeSpellingCard({
  card,
  answer,
  checked,
  result,
  onSubmit
}: PracticeSpellingCardProps) {
  const rawInput: string = answer.rawInput ?? '';
  const spec = card.spelling;
  const targetAnswer = (spec?.answer || '').trim();
  const caseSensitive = Boolean(spec?.case_sensitive);
  const acceptedAnswers = (spec?.accepted_answers || []).filter((a) => (a || '').trim() !== '');

  // Use the initialized mask snapshot from answer, falling back gracefully if not yet populated
  let answerChars: string[] = Array.isArray(answer.answerChars) ? answer.answerChars : [];
  let revealed: boolean[] = Array.isArray(answer.revealed) ? answer.revealed : [];
  if (answerChars.length === 0 && targetAnswer) {
    const fallback = buildSpellingMask(spec);
    answerChars = fallback.answerChars;
    revealed = fallback.revealed;
  }

  const diffTiles: SpellingDiffTile[] | null =
    checked && result
      ? result.isCorrect
        ? answerChars.map((ch) => ({
            char: ch,
            status: /\s/.test(ch) ? 'space' : 'match'
          }))
        : diffSpellingChars(rawInput, targetAnswer, caseSensitive)
      : null;

  const tileItems: TileGroupItem[] = answerChars.map((ch, idx) => ({
    char: ch,
    revealed: Boolean(revealed[idx]),
    diff: diffTiles ? diffTiles[idx] : undefined
  }));
  const wordGroups = splitIntoWordGroups(tileItems);

  const inputStatus: '' | 'correct' | 'wrong' | 'warn' = checked
    ? result?.isCorrect
      ? 'correct'
      : 'wrong'
    : answer.validationError
      ? 'warn'
      : '';

  const inputStatusClass =
    inputStatus === 'correct'
      ? 'border-status-success bg-status-success/10'
      : inputStatus === 'wrong'
        ? 'border-status-error bg-status-error/10'
        : inputStatus === 'warn'
          ? 'border-status-warn bg-card'
          : 'border-border bg-card focus:border-border-focus';

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function handleKeydown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="field-label">Type the complete word or phrase:</span>
        {caseSensitive && (
          <span className="text-[9.5px] font-mono uppercase tracking-[0.4px] px-1.5 py-0.5 rounded-[3px] bg-surface border border-border text-dim">
            Case-sensitive
          </span>
        )}
      </div>

      {/* Masked / Diff Letter Tiles */}
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 rounded-[5px] bg-card border border-border"
        aria-label="Masked word"
      >
        {wordGroups.map((group, gIdx) => (
          <div key={gIdx} className="inline-flex flex-wrap items-center gap-1">
            {group.map((tile, tIdx) => {
              if (checked && tile.diff) {
                const status = tile.diff.status;
                const tileClass =
                  status === 'match'
                    ? 'bg-status-success/15 border-status-success/50 text-status-success'
                    : status === 'mismatch'
                      ? 'bg-status-error/15 border-status-error/60 text-status-error'
                      : 'bg-status-warn/15 border-status-warn/60 text-status-warn';
                const tooltip =
                  status === 'mismatch' && tile.diff.typedChar
                    ? `Expected "${tile.char}", typed "${tile.diff.typedChar}"`
                    : status === 'missing'
                      ? `Missing "${tile.char}"`
                      : undefined;
                return (
                  <span
                    key={tIdx}
                    title={tooltip}
                    className={`inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border font-mono text-[14px] font-semibold select-text ${tileClass}`}
                  >
                    {tile.char}
                  </span>
                );
              }

              if (tile.revealed) {
                return (
                  <span
                    key={tIdx}
                    className="inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border border-border bg-surface text-main font-mono text-[14px] font-semibold select-none"
                  >
                    {tile.char}
                  </span>
                );
              }

              return (
                <span
                  key={tIdx}
                  aria-label="hidden letter"
                  className="inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border border-dashed border-border-focus/60 bg-primary/50 text-dim font-mono text-[14px] select-none"
                >
                  _
                </span>
              );
            })}
          </div>
        ))}
      </div>

      {/* Single Text Input */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          className={`flex-1 min-w-0 font-mono border rounded px-2.5 py-1.5 text-xs text-main focus:outline-none ${inputStatusClass}`}
          placeholder="Type the full spelling..."
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          disabled={checked}
          value={rawInput}
          onChange={(e) => {
            answer.rawInput = e.target.value;
            clearValidation();
          }}
          onKeyDown={handleKeydown}
        />
        {checked && result && (
          <span
            className={`text-xs font-bold shrink-0 px-1 ${
              result.isCorrect ? 'text-status-success' : 'text-status-error'
            }`}
          >
            {result.isCorrect ? '✓' : '✗'}
          </span>
        )}
      </div>

      {!checked && answer.validationError && (
        <div className="text-[11px] text-status-warn leading-[1.4]">{answer.validationError}</div>
      )}

      {checked && result && !result.isCorrect && (
        <div className="flex flex-col gap-1 text-[11px] text-muted bg-card border border-border rounded px-2.5 py-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-dim">Expected:</span>
            <code className="font-mono text-xs font-semibold text-main bg-surface px-1.5 py-0.5 rounded-[3px] select-text">
              {targetAnswer}
            </code>
          </div>
          {acceptedAnswers.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-dim">Also accepted:</span>
              {acceptedAnswers.map((alt, i) => (
                <code
                  key={i}
                  className="font-mono text-[11px] text-muted bg-surface px-1.5 py-0.5 rounded-[3px] select-text"
                >
                  {alt}
                </code>
              ))}
            </div>
          )}
        </div>
      )}

      {checked && card.solution && (
        <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-1.5">
          <span className="field-label">Explanation:</span>
          <div
            className="qst-prose"
            dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(card.solution) }}
          />
        </div>
      )}
    </div>
  );
});

export default PracticeSpellingCard;
