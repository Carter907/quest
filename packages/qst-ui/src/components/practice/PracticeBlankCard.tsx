import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '../../markdown';
import {
  formatExpectedNumericSpec,
  formatNumericValue,
  parseNumericExpression
} from '../../stores/numericGrading';
import { getExpectedMathAnswers, preloadComputeEngine } from '../../stores/mathGrading';
import type { PracticeResultState } from '../../stores/types';
import RichOptionSelect from './RichOptionSelect';
import MathFieldInput from './MathFieldInput';
import PracticeSolution from './PracticeSolution';
import type { quiz } from '../../models';

interface PracticeBlankCardProps {
  card: quiz.QuizItemDTO;
  answer: Record<string, any>;
  checked: boolean;
  result?: PracticeResultState | null;
  onSubmit?: () => void;
}

const PracticeBlankCard = observer(function PracticeBlankCard({
  card,
  answer,
  checked,
  result = null,
  onSubmit
}: PracticeBlankCardProps) {
  useEffect(() => {
    const hasMathBlank = Object.values(card.blanks || {}).some((b) => b.type === 'math');
    if (hasMathBlank) {
      preloadComputeEngine();
    }
  }, [card]);

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function toggleBlankInputMode(tok: string) {
    if (!answer.inputModes) answer.inputModes = {};
    answer.inputModes[tok] = !answer.inputModes[tok];
    if (answer.inputModes[tok]) {
      preloadComputeEngine();
    }
  }

  function setBlankVal(tok: string, val: string) {
    if (!answer.blanks) answer.blanks = {};
    answer.blanks[tok] = val;
  }

  function handleKeydown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }

  function statusInputClass(status: '' | 'correct' | 'wrong'): string {
    if (status === 'correct') return 'border-status-success bg-status-success/10';
    if (status === 'wrong') return 'border-status-error bg-status-error/10';
    return 'border-border bg-card focus:border-border-focus';
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="field-label">Fill in each blank token:</span>
      {Object.entries(card.blanks || {}).map(([tok, def]) => {
        const rawVal: string = (answer.blanks && answer.blanks[tok]) || '';
        const isNumeric = def.type === 'numeric';
        const isMath = def.type === 'math';
        const modeFlag = Boolean(answer.inputModes && answer.inputModes[tok]);
        const parsed = isNumeric && !modeFlag ? parseNumericExpression(rawVal) : null;
        const blankStatus =
          checked && result?.blankResults ? result.blankResults[tok] : undefined;
        const fieldStatus: '' | 'correct' | 'wrong' =
          blankStatus === true ? 'correct' : blankStatus === false ? 'wrong' : '';
        const unit = isNumeric ? (def.unit || '').trim() : '';
        const expectedNum = isNumeric ? formatExpectedNumericSpec(def) : null;
        const expectedMath = isMath ? getExpectedMathAnswers(def) : [];

        return (
          <div key={tok} className="flex flex-col gap-[3px]">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-bold text-[11px] text-dim min-w-8 shrink-0">
                [{tok}]
              </span>

              {def.type === 'dropdown' ? (
                <div className="flex-1 min-w-0">
                  <RichOptionSelect
                    value={rawVal}
                    onChange={(val) => {
                      setBlankVal(tok, val);
                      clearValidation();
                    }}
                    options={
                      (answer.dropdownOptions && answer.dropdownOptions[tok]) ||
                      def.options ||
                      []
                    }
                    placeholder="Select an option..."
                    disabled={checked}
                  />
                </div>
              ) : isMath ? (
                <>
                  {modeFlag ? (
                    <input
                      type="text"
                      className={`flex-1 min-w-0 font-mono border rounded px-2 py-1.5 text-[11px] text-main focus:outline-none ${statusInputClass(fieldStatus)}`}
                      placeholder="Raw LaTeX..."
                      disabled={checked}
                      value={rawVal}
                      onChange={(e) => {
                        setBlankVal(tok, e.target.value);
                        clearValidation();
                      }}
                      onKeyDown={handleKeydown}
                    />
                  ) : (
                    <MathFieldInput
                      value={rawVal}
                      onChange={(val) => setBlankVal(tok, val)}
                      disabled={checked}
                      placeholder="Math..."
                      compact
                      status={fieldStatus}
                      onInput={clearValidation}
                      onSubmit={onSubmit}
                    />
                  )}
                  {!checked && (
                    <button
                      type="button"
                      className={`border rounded-[3px] px-[5px] py-[3px] text-[9px] font-semibold font-mono cursor-pointer shrink-0 ${
                        modeFlag
                          ? 'bg-selection border-accent text-main'
                          : 'bg-surface border-border text-dim hover:border-border-focus hover:text-main'
                      }`}
                      onClick={() => toggleBlankInputMode(tok)}
                      title={
                        modeFlag ? 'Switch to visual MathLive editor' : 'Switch to raw LaTeX input'
                      }
                    >
                      {modeFlag ? 'Vis' : 'TeX'}
                    </button>
                  )}
                </>
              ) : isNumeric ? (
                <>
                  {modeFlag ? (
                    <MathFieldInput
                      value={rawVal}
                      onChange={(val) => setBlankVal(tok, val)}
                      disabled={checked}
                      placeholder="Value..."
                      compact
                      status={fieldStatus}
                      onInput={clearValidation}
                      onSubmit={onSubmit}
                    />
                  ) : (
                    <input
                      type="text"
                      className={`flex-1 min-w-0 font-mono border rounded px-2 py-1.5 text-[11px] text-main focus:outline-none ${statusInputClass(fieldStatus)}`}
                      placeholder="Number or expr (e.g. pi/4)..."
                      disabled={checked}
                      value={rawVal}
                      onChange={(e) => {
                        setBlankVal(tok, e.target.value);
                        clearValidation();
                      }}
                      onKeyDown={handleKeydown}
                    />
                  )}
                  {unit && (
                    <span
                      className="inline-flex items-center px-[7px] py-[3px] bg-surface border border-border rounded text-[11px] text-muted shrink-0 qst-inline-md"
                      dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(unit, true) }}
                    />
                  )}
                  {!checked && (
                    <button
                      type="button"
                      className={`border rounded-[3px] px-[5px] py-[3px] text-[9px] font-semibold font-mono cursor-pointer shrink-0 ${
                        modeFlag
                          ? 'bg-selection border-accent text-main'
                          : 'bg-surface border-border text-dim hover:border-border-focus hover:text-main'
                      }`}
                      onClick={() => toggleBlankInputMode(tok)}
                      title={
                        modeFlag ? 'Switch to plain text input' : 'Switch to visual MathLive editor'
                      }
                    >
                      {modeFlag ? 'Txt' : 'fx'}
                    </button>
                  )}
                </>
              ) : (
                <input
                  type="text"
                  className={`flex-1 min-w-0 border rounded px-2 py-1.5 text-[11px] text-main focus:outline-none ${statusInputClass(fieldStatus)}`}
                  placeholder="Enter answer..."
                  disabled={checked}
                  value={rawVal}
                  onChange={(e) => {
                    setBlankVal(tok, e.target.value);
                    clearValidation();
                  }}
                  onKeyDown={handleKeydown}
                />
              )}

              {blankStatus !== undefined && (
                <span
                  className={`text-[11px] font-bold px-[5px] py-px rounded-[3px] shrink-0 border ${
                    blankStatus
                      ? 'text-status-success bg-status-success/10 border-status-success/25'
                      : 'text-status-error bg-status-error/10 border-status-error/25'
                  }`}
                >
                  {blankStatus ? '✓' : '✗'}
                </span>
              )}
            </div>

            {!checked && isNumeric && !modeFlag && rawVal.trim() !== '' && parsed && (
              parsed.ok && parsed.isExpression ? (
                <div className="pl-[38px] text-[10px] flex items-center flex-wrap gap-1 text-muted font-mono">
                  = {formatNumericValue(parsed.value)}
                </div>
              ) : !parsed.ok && !parsed.empty ? (
                <div className="pl-[38px] text-[10px] flex items-center flex-wrap gap-1 text-status-warn">
                  {parsed.error}
                </div>
              ) : null
            )}

            {!checked && isMath && modeFlag && rawVal.trim() !== '' && (
              <div
                className="pl-[38px] text-[11px] flex items-center flex-wrap gap-1 text-muted qst-inline-md"
                dangerouslySetInnerHTML={{
                  __html: renderMarkdownWithLatex(`$${rawVal}$`, true)
                }}
              />
            )}

            {checked && (blankStatus === false || result?.gaveUp) && (
              <div className="pl-[38px] text-[11px] flex items-center flex-wrap gap-1 text-main">
                <span className="text-dim font-semibold uppercase text-[9px] tracking-[0.4px]">
                  Expected:
                </span>
                {def.type === 'dropdown' ? (
                  <span
                    className="qst-inline-md"
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdownWithLatex(def.correct || '', true)
                    }}
                  />
                ) : isNumeric && expectedNum ? (
                  <>
                    <span className="qst-inline-md">
                      {expectedNum.primaryIsMarkdown ? (
                        <span
                          dangerouslySetInnerHTML={{
                            __html: renderMarkdownWithLatex(expectedNum.primary, true)
                          }}
                        />
                      ) : (
                        <strong>{expectedNum.primary}</strong>
                      )}
                    </span>
                    {expectedNum.unit && (
                      <span
                        className="text-muted qst-inline-md"
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdownWithLatex(expectedNum.unit, true)
                        }}
                      />
                    )}
                    {expectedNum.toleranceNote && (
                      <span className="text-dim font-mono text-[10px]">
                        ({expectedNum.toleranceNote})
                      </span>
                    )}
                  </>
                ) : isMath && expectedMath.length > 0 ? (
                  expectedMath.map((exp, idx) => (
                    <span key={`${exp}-${idx}`} className="inline-flex items-center gap-1">
                      {idx > 0 && <span className="text-dim text-[10px]">or</span>}
                      <span
                        className="qst-inline-md text-[13px]"
                        dangerouslySetInnerHTML={{
                          __html: renderMarkdownWithLatex(`$\\displaystyle ${exp}$`, true)
                        }}
                      />
                    </span>
                  ))
                ) : (
                  <strong>{(def.answers || []).join(' | ')}</strong>
                )}
              </div>
            )}
          </div>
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

export default PracticeBlankCard;
