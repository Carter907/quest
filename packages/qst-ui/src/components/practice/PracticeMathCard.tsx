import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import MarkdownView from '../shared/MarkdownView';
import { getExpectedMathAnswers, preloadComputeEngine } from '../../stores/mathGrading';
import type { PracticeResultState } from '../../stores/types';
import type { quiz } from '../../models';
import MathFieldInput from './MathFieldInput';

interface PracticeMathCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  result: PracticeResultState | null;
  onSubmit?: () => void;
}

const PracticeMathCard = observer(function PracticeMathCard({
  card,
  answer,
  checked,
  result,
  onSubmit
}: PracticeMathCardProps) {
  useEffect(() => {
    preloadComputeEngine();
  }, []);

  const expectedAnswers = getExpectedMathAnswers(card.math);
  const isExactMode = (card.math?.grading_mode || '').toLowerCase() === 'exact';
  const rawMode = Boolean(answer.rawMode);
  const inputStatus: '' | 'correct' | 'wrong' | 'warn' = checked
    ? result?.gaveUp
      ? ''
      : result?.isCorrect
        ? 'correct'
        : 'wrong'
    : answer.validationError
      ? 'warn'
      : '';

  function clearValidation() {
    if (answer.validationError) {
      answer.validationError = '';
    }
  }

  function handleRawKeydown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }

  const rawStatusClass =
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
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="field-label">Enter a mathematical expression:</span>
          {isExactMode && (
            <span
              className="text-[9px] font-bold uppercase tracking-[0.4px] px-[5px] py-px rounded-[3px] bg-status-info/[0.12] border border-status-info/35 text-status-info"
              title="Answer must match the required algebraic form"
            >
              Exact Form
            </span>
          )}
        </div>
        {!checked && (
          <button
            type="button"
            className={`border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-semibold font-mono cursor-pointer shrink-0 ${
              rawMode
                ? 'bg-selection border-accent text-main'
                : 'bg-surface border-border text-dim hover:border-border-focus hover:text-main'
            }`}
            onClick={() => {
              answer.rawMode = !rawMode;
            }}
            title={rawMode ? 'Switch to visual MathLive editor' : 'Switch to raw LaTeX input'}
          >
            {rawMode ? 'Visual' : 'LaTeX'}
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        {rawMode ? (
          <input
            type="text"
            className={`flex-1 min-w-0 font-mono border rounded px-2 py-1.5 text-xs text-main focus:outline-none ${rawStatusClass}`}
            placeholder={'e.g. 3x^2 + 2 or \\frac{1}{2}'}
            disabled={checked}
            value={answer.latex || ''}
            onChange={(e) => {
              answer.latex = e.target.value;
              clearValidation();
            }}
            onKeyDown={handleRawKeydown}
          />
        ) : (
          <MathFieldInput
            value={answer.latex || ''}
            onChange={(val) => {
              answer.latex = val;
            }}
            disabled={checked}
            placeholder="Type math..."
            status={inputStatus}
            onInput={clearValidation}
            onSubmit={onSubmit}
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
        <>
          {rawMode && (answer.latex || '').trim() !== '' && (
            <div className="flex items-center gap-1.5 px-2 py-1 bg-surface border border-border-subtle rounded text-xs">
              <span className="text-[9.5px] font-semibold uppercase text-dim">Preview:</span>
              <span
                className="qst-inline-md"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdownWithLatex(`$${answer.latex}$`, true)
                }}
              />
            </div>
          )}
          {answer.validationError && (
            <div className="text-[11px] text-status-warn bg-status-warn/[0.12] border border-status-warn/35 rounded px-2 py-[5px]">
              {answer.validationError}
            </div>
          )}
        </>
      ) : (
        <>
          {expectedAnswers.length > 0 && !result?.isCorrect && (
            <div className="flex items-center flex-wrap gap-1.5 px-2 py-1.5 bg-surface border border-border rounded text-xs text-main">
              <span className="text-dim font-semibold uppercase text-[9px] tracking-[0.4px]">
                {expectedAnswers.length > 1 ? 'Expected (any):' : 'Expected:'}
              </span>
              <div className="inline-flex items-center flex-wrap gap-1.5">
                {expectedAnswers.map((exp, idx) => (
                  <span key={`${exp}-${idx}`} className="inline-flex items-center gap-1.5">
                    {idx > 0 && <span className="text-[10px] text-dim">or</span>}
                    <span
                      className="qst-inline-md text-[13px]"
                      dangerouslySetInnerHTML={{
                        __html: renderMarkdownWithLatex(`$\\displaystyle ${exp}$`, true)
                      }}
                    />
                  </span>
                ))}
              </div>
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

export default PracticeMathCard;
