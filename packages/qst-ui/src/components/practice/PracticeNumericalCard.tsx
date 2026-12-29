import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import MarkdownView from '../shared/MarkdownView';
import {
  formatExpectedNumericSpec,
  formatNumericValue,
  parseNumericExpression
} from '../../stores/numericGrading';
import { evaluateLatexToNumber, preloadComputeEngine } from '../../stores/mathGrading';
import type { PracticeResultState } from '../../stores/types';
import type { quiz } from '../../models';
import MathFieldInput from './MathFieldInput';

interface PracticeNumericalCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  result: PracticeResultState | null;
  onSubmit?: () => void;
}

const PracticeNumericalCard = observer(function PracticeNumericalCard({
  card,
  answer,
  checked,
  result,
  onSubmit
}: PracticeNumericalCardProps) {
  const rawInput: string = answer.rawInput ?? '';
  const useMathLive = Boolean(answer.useMathLive);
  const parsed = !useMathLive ? parseNumericExpression(rawInput) : null;
  const expected = formatExpectedNumericSpec(card.numeric);
  const unit = (card.numeric?.unit || '').trim();
  const inputStatus: '' | 'correct' | 'wrong' | 'warn' = checked
    ? result?.gaveUp
      ? ''
      : result?.isCorrect
        ? 'correct'
        : 'wrong'
    : answer.validationError
      ? 'warn'
      : '';

  const [latexPreviewVal, setLatexPreviewVal] = useState('');
  const [latexPreviewErr, setLatexPreviewErr] = useState('');
  const evalSeqRef = useRef(0);

  useEffect(() => {
    if (!useMathLive || checked) {
      setLatexPreviewVal('');
      setLatexPreviewErr('');
      return;
    }
    preloadComputeEngine();
    const input = rawInput.trim();
    if (!input) {
      setLatexPreviewVal('');
      setLatexPreviewErr('');
      return;
    }
    const seq = ++evalSeqRef.current;
    const timer = setTimeout(() => {
      void evaluateLatexToNumber(input).then((res) => {
        if (seq !== evalSeqRef.current) return;
        if (res.ok) {
          setLatexPreviewVal(formatNumericValue(res.value));
          setLatexPreviewErr('');
        } else {
          setLatexPreviewVal('');
          setLatexPreviewErr(res.empty ? '' : res.error);
        }
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [useMathLive, checked, rawInput]);

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function handleKeydown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }

  const inputStatusClass =
    inputStatus === 'correct'
      ? 'border-status-success bg-status-success/10'
      : inputStatus === 'wrong'
        ? 'border-status-error bg-status-error/10'
        : inputStatus === 'warn'
          ? 'border-status-warn bg-card'
          : 'border-border bg-card focus:border-border-focus';

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-1.5">
        <span className="field-label [&_code]:font-mono [&_code]:text-[10px] [&_code]:bg-surface [&_code]:px-[3px] [&_code]:rounded-[2px]">
          {useMathLive ? (
            'Enter a numerical expression using the math editor:'
          ) : (
            <>
              Enter a number or math expression (e.g. <code>1/2</code>, <code>pi/4</code>,{' '}
              <code>sqrt(2)</code>):
            </>
          )}
        </span>
        {!checked && (
          <button
            type="button"
            className={`border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-semibold font-mono cursor-pointer shrink-0 ${
              useMathLive
                ? 'bg-selection border-accent text-main'
                : 'bg-surface border-border text-dim hover:border-border-focus hover:text-main'
            }`}
            onClick={() => {
              answer.useMathLive = !useMathLive;
              if (!useMathLive) preloadComputeEngine();
            }}
            title={useMathLive ? 'Switch to plain text input' : 'Switch to visual MathLive editor'}
          >
            {useMathLive ? 'Text' : 'fx'}
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {useMathLive ? (
          <MathFieldInput
            value={rawInput}
            onChange={(val) => {
              answer.rawInput = val;
            }}
            disabled={checked}
            placeholder="Enter value..."
            status={inputStatus}
            onInput={clearValidation}
            onSubmit={onSubmit}
          />
        ) : (
          <input
            type="text"
            className={`flex-1 min-w-0 font-mono border rounded px-2 py-1.5 text-xs text-main focus:outline-none ${inputStatusClass}`}
            placeholder="Enter value..."
            disabled={checked}
            value={rawInput}
            onChange={(e) => {
              answer.rawInput = e.target.value;
              clearValidation();
            }}
            onKeyDown={handleKeydown}
          />
        )}
        {unit && (
          <span
            className="inline-flex items-center px-2 py-1 bg-surface border border-border rounded text-[11px] text-muted shrink-0 qst-inline-md"
            dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(unit, true) }}
          />
        )}
        {checked && result && !result.gaveUp && (
          <span
            className={`text-[11px] font-bold px-1.5 py-0.5 rounded-[3px] shrink-0 border ${
              result.isCorrect
                ? 'text-status-success bg-status-success/10 border-status-success/25'
                : 'text-status-error bg-status-error/10 border-status-error/25'
            }`}
          >
            {result.isCorrect ? '✓' : '✗'}
          </span>
        )}
      </div>

      {!checked ? (
        answer.validationError ? (
          <div className="text-[11px] text-status-warn bg-status-warn/[0.12] border border-status-warn/35 rounded px-2 py-[5px]">
            {answer.validationError}
          </div>
        ) : useMathLive && rawInput.trim() !== '' ? (
          latexPreviewVal ? (
            <div className="inline-flex items-center gap-[5px] text-[11px] text-muted font-mono pl-0.5">
              <span className="text-dim">=</span>
              <span className="text-main">{latexPreviewVal}</span>
            </div>
          ) : latexPreviewErr ? (
            <div className="text-[10px] text-status-warn pl-0.5">{latexPreviewErr}</div>
          ) : null
        ) : !useMathLive && rawInput.trim() !== '' && parsed ? (
          parsed.ok && parsed.isExpression ? (
            <div className="inline-flex items-center gap-[5px] text-[11px] text-muted font-mono pl-0.5">
              <span className="text-dim">=</span>
              <span className="text-main">{formatNumericValue(parsed.value)}</span>
            </div>
          ) : !parsed.ok && !parsed.empty ? (
            <div className="text-[10px] text-status-warn pl-0.5">{parsed.error}</div>
          ) : null
        ) : null
      ) : (
        <>
          {(!result?.isCorrect || expected.primaryIsMarkdown || expected.toleranceNote) && (
            <div className="flex items-center flex-wrap gap-[5px] px-2 py-1.5 bg-surface border border-border rounded text-[11px] text-main">
              <span className="text-dim font-semibold uppercase text-[9px] tracking-[0.4px]">
                Expected:
              </span>
              <span className="qst-inline-md">
                {expected.primaryIsMarkdown ? (
                  <span
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdownWithLatex(expected.primary, true)
                    }}
                  />
                ) : (
                  <strong>{expected.primary}</strong>
                )}
              </span>
              {expected.unit && (
                <span
                  className="text-muted qst-inline-md"
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdownWithLatex(expected.unit, true)
                  }}
                />
              )}
              {expected.toleranceNote && (
                <span className="text-dim font-mono text-[10px]">({expected.toleranceNote})</span>
              )}
            </div>
          )}

          {card.solution && (
            <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-1.5">
              <span className="field-label">Worked Solution:</span>
              <MarkdownView source={card.solution} className="qst-prose" />
            </div>
          )}
        </>
      )}
    </div>
  );
});

export default PracticeNumericalCard;
