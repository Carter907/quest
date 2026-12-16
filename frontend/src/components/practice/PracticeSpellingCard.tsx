import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';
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

interface IndexedTile {
  idx: number;
  char: string;
  isSpace: boolean;
  revealed: boolean;
  diff?: SpellingDiffTile;
}

type TileSegment =
  | { kind: 'word'; tiles: IndexedTile[] }
  | { kind: 'space'; tile: IndexedTile };

function buildSegments(items: IndexedTile[]): TileSegment[] {
  const segments: TileSegment[] = [];
  let currentWord: IndexedTile[] = [];

  for (const item of items) {
    if (item.isSpace) {
      if (currentWord.length > 0) {
        segments.push({ kind: 'word', tiles: currentWord });
        currentWord = [];
      }
      segments.push({ kind: 'space', tile: item });
    } else {
      currentWord.push(item);
    }
  }
  if (currentWord.length > 0) {
    segments.push({ kind: 'word', tiles: currentWord });
  }
  return segments;
}

const PracticeSpellingCard = observer(function PracticeSpellingCard({
  card,
  answer,
  checked,
  result,
  onSubmit
}: PracticeSpellingCardProps) {
  const rawInput: string = answer.rawInput ?? '';
  const typedChars = Array.from(rawInput);
  const spec = card.spelling;
  const targetAnswer = (spec?.answer || '').trim();
  const caseSensitive = Boolean(spec?.case_sensitive);
  const acceptedAnswers = (spec?.accepted_answers || []).filter((a) => (a || '').trim() !== '');

  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [caretIndex, setCaretIndex] = useState(typedChars.length);

  // Auto-focus the unified tile input when a new unchecked card loads
  useEffect(() => {
    if (!checked) {
      const el = inputRef.current;
      if (el) {
        el.focus();
        const len = el.value.length;
        setCaretIndex(len);
      }
    }
  }, [card.id, checked]);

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

  const indexedTiles: IndexedTile[] = answerChars.map((ch, idx) => ({
    idx,
    char: ch,
    isSpace: /\s/.test(ch),
    revealed: Boolean(revealed[idx]),
    diff: diffTiles ? diffTiles[idx] : undefined
  }));
  const segments = buildSegments(indexedTiles);
  const overflowChars = !checked && typedChars.length > answerChars.length
    ? typedChars.slice(answerChars.length)
    : [];

  const containerStatusClass = checked
    ? result?.isCorrect
      ? 'border-status-success/60 bg-status-success/[0.04]'
      : 'border-status-error/60 bg-status-error/[0.04]'
    : answer.validationError
      ? 'border-status-warn bg-card'
      : focused
        ? 'border-accent bg-card'
        : 'border-border bg-card hover:border-border-focus';

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function syncCaret(el: HTMLInputElement | null) {
    if (!el) return;
    const pos = el.selectionStart;
    setCaretIndex(typeof pos === 'number' ? pos : Array.from(el.value).length);
  }

  function focusAt(index?: number) {
    if (checked) return;
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (typeof index === 'number') {
      const clamped = Math.max(0, Math.min(index, el.value.length));
      el.setSelectionRange(clamped, clamped);
      setCaretIndex(clamped);
    } else {
      syncCaret(el);
    }
  }

  function handleKeydown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }

  const showTrailingCursor =
    !checked && focused && caretIndex >= answerChars.length + overflowChars.length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="field-label">
          {checked ? 'Result:' : 'Type the complete word or phrase:'}
        </span>
        <div className="flex items-center gap-1.5">
          {!checked && rawInput.length > 0 && (
            <button
              type="button"
              className="bg-transparent border-none text-[10px] text-dim hover:text-main cursor-pointer px-1"
              onClick={() => {
                answer.rawInput = '';
                clearValidation();
                focusAt(0);
              }}
              title="Clear typed answer"
            >
              Clear
            </button>
          )}
          {caseSensitive && (
            <span className="text-[9.5px] font-mono uppercase tracking-[0.4px] px-1.5 py-0.5 rounded-[3px] bg-surface border border-border text-dim">
              Case-sensitive
            </span>
          )}
        </div>
      </div>

      {/* Unified Ghost-Hint Tile Input */}
      <div
        role="group"
        aria-label="Spelling input"
        onClick={() => focusAt()}
        className={`relative flex flex-wrap items-center gap-y-2 p-3 rounded-[5px] border transition-colors duration-100 ${
          checked ? 'cursor-default' : 'cursor-text'
        } ${containerStatusClass}`}
      >
        <input
          ref={inputRef}
          type="text"
          aria-label="Type the complete spelling"
          className="absolute opacity-0 w-px h-px pointer-events-none"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          disabled={checked}
          value={rawInput}
          onFocus={(e) => {
            setFocused(true);
            syncCaret(e.currentTarget);
          }}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            answer.rawInput = e.target.value;
            clearValidation();
            syncCaret(e.currentTarget);
          }}
          onKeyUp={(e) => syncCaret(e.currentTarget)}
          onSelect={(e) => syncCaret(e.currentTarget)}
          onKeyDown={handleKeydown}
        />

        {segments.map((seg, sIdx) => {
          if (seg.kind === 'space') {
            const tile = seg.tile;
            const typedChar = typedChars[tile.idx];
            const isActive = !checked && focused && caretIndex === tile.idx;

            if (checked) {
              return <span key={`sp-${sIdx}`} className="w-3.5 inline-block" aria-hidden="true" />;
            }

            return (
              <span
                key={`sp-${sIdx}`}
                onClick={(e) => {
                  e.stopPropagation();
                  focusAt(tile.idx);
                }}
                title="Space"
                className={`inline-flex items-center justify-center min-w-[18px] h-[32px] mx-1 rounded-[4px] font-mono text-[12px] select-none transition-all duration-75 ${
                  isActive
                    ? 'border border-accent ring-2 ring-accent/40 bg-accent/10 text-accent'
                    : typedChar !== undefined && !/\s/.test(typedChar)
                      ? 'border border-border-focus/80 bg-surface text-main font-semibold px-1 min-w-[26px]'
                      : 'border border-transparent text-dim/40'
                }`}
              >
                {typedChar !== undefined && !/\s/.test(typedChar)
                  ? typedChar
                  : isActive
                    ? '␣'
                    : ''}
              </span>
            );
          }

          return (
            <div key={`w-${sIdx}`} className="inline-flex flex-wrap items-center gap-1">
              {seg.tiles.map((tile) => {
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
                      key={tile.idx}
                      title={tooltip}
                      className={`inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border font-mono text-[14px] font-semibold select-text ${tileClass}`}
                    >
                      {tile.char}
                    </span>
                  );
                }

                const typedChar = typedChars[tile.idx];
                const isTyped = typedChar !== undefined;
                const isActive = focused && caretIndex === tile.idx;

                const activeRing = isActive ? 'ring-2 ring-accent/50 border-accent' : '';

                if (isTyped) {
                  return (
                    <span
                      key={tile.idx}
                      onClick={(e) => {
                        e.stopPropagation();
                        focusAt(tile.idx);
                      }}
                      className={`inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border font-mono text-[14px] font-semibold select-none transition-all duration-75 bg-surface text-main ${
                        isActive ? activeRing : 'border-border-focus/80'
                      }`}
                    >
                      {/\s/.test(typedChar) ? '␣' : typedChar}
                    </span>
                  );
                }

                if (tile.revealed) {
                  return (
                    <span
                      key={tile.idx}
                      onClick={(e) => {
                        e.stopPropagation();
                        focusAt(tile.idx);
                      }}
                      className={`inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border font-mono text-[14px] font-medium select-none transition-all duration-75 bg-surface/50 text-dim/85 ${
                        isActive ? activeRing : 'border-border'
                      }`}
                    >
                      {tile.char}
                    </span>
                  );
                }

                return (
                  <span
                    key={tile.idx}
                    aria-label="hidden letter"
                    onClick={(e) => {
                      e.stopPropagation();
                      focusAt(tile.idx);
                    }}
                    className={`inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border border-dashed font-mono text-[14px] select-none transition-all duration-75 bg-primary/50 text-dim/55 ${
                      isActive ? activeRing : 'border-border-focus/55'
                    }`}
                  >
                    _
                  </span>
                );
              })}
            </div>
          );
        })}

        {/* Dynamic Overflow Tiles (when user types past target length) */}
        {overflowChars.length > 0 && (
          <div className="inline-flex flex-wrap items-center gap-1 ml-1">
            {overflowChars.map((ch, oIdx) => {
              const globalIdx = answerChars.length + oIdx;
              const isActive = focused && caretIndex === globalIdx;
              return (
                <span
                  key={`ov-${globalIdx}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    focusAt(globalIdx);
                  }}
                  className={`inline-flex items-center justify-center min-w-[26px] h-[32px] px-1 rounded-[4px] border border-dashed font-mono text-[14px] font-semibold select-none transition-all duration-75 bg-surface/80 text-main ${
                    isActive ? 'ring-2 ring-accent/50 border-accent' : 'border-border-focus/70'
                  }`}
                >
                  {/\s/.test(ch) ? '␣' : ch}
                </span>
              );
            })}
          </div>
        )}

        {/* Trailing caret indicator when cursor is at the very end */}
        {showTrailingCursor && (
          <span
            aria-hidden="true"
            className="inline-block w-[2px] h-[22px] ml-1.5 rounded-full bg-accent animate-pulse"
          />
        )}
      </div>

      {!checked && !answer.validationError && (
        <div className="text-[10.5px] text-dim leading-[1.35]">
          {focused
            ? 'Type the full word directly and press Enter to check.'
            : 'Click the tiles above to type your answer.'}
        </div>
      )}

      {!checked && answer.validationError && (
        <div className="text-[11px] text-status-warn leading-[1.4]">{answer.validationError}</div>
      )}

      {checked && result && !result.isCorrect && (
        <div className="flex flex-col gap-1 text-[11px] text-muted bg-card border border-border rounded px-2.5 py-2">
          {rawInput.trim() && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-dim">You typed:</span>
              <code className="font-mono text-xs text-status-error bg-surface px-1.5 py-0.5 rounded-[3px] select-text">
                {rawInput.trim()}
              </code>
            </div>
          )}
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
