import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import type { EditableMathSpec } from '../../stores/types';
import MathFieldInput from '../practice/MathFieldInput';

interface MathSpecEditorProps {
  spec: EditableMathSpec;
  compact?: boolean;
}

const MathSpecEditor = observer(function MathSpecEditor({
  spec,
  compact = false
}: MathSpecEditorProps) {
  const [rawLatexMode, setRawLatexMode] = useState(false);

  function addAnswerVariant() {
    spec.answers = [...spec.answers, ''];
  }

  function removeAnswerVariant(idx: number) {
    if (spec.answers.length > 1) {
      spec.answers = spec.answers.filter((_, i) => i !== idx);
    }
  }

  return (
    <div
      className={
        compact
          ? 'flex flex-col gap-1.5 bg-transparent border-0 border-t border-dashed border-border rounded-none pt-1.5'
          : 'flex flex-col gap-2 bg-card border border-border rounded-[3px] p-2'
      }
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="field-label">Grading Mode:</span>
        <div className="inline-flex border border-border rounded-[3px] overflow-hidden">
          <button
            type="button"
            className={`border-none text-[10px] px-[7px] py-[3px] cursor-pointer ${
              spec.gradingMode === 'equivalent'
                ? 'bg-accent text-dark font-semibold'
                : 'bg-surface text-dim'
            }`}
            onClick={() => {
              spec.gradingMode = 'equivalent';
            }}
            title="Accept any algebraically equivalent form (e.g. 2x + 1 and 1 + 2x)"
          >
            Equivalent
          </button>
          <button
            type="button"
            className={`border-none text-[10px] px-[7px] py-[3px] cursor-pointer ${
              spec.gradingMode === 'exact'
                ? 'bg-accent text-dark font-semibold'
                : 'bg-surface text-dim'
            }`}
            onClick={() => {
              spec.gradingMode = 'exact';
            }}
            title="Require exact algebraic form (e.g. factored (x-3)(x+3) rather than x^2-9)"
          >
            Exact Form
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-[5px]">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[9.5px] text-dim font-semibold">
            Expected Expression{spec.answers.length > 1 ? 's (any accepted)' : ''}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={`border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-semibold cursor-pointer ${
                rawLatexMode
                  ? 'bg-selection border-accent text-main'
                  : 'bg-surface border-border text-muted hover:border-border-focus hover:text-main'
              }`}
              onClick={() => setRawLatexMode((prev) => !prev)}
              title={rawLatexMode ? 'Use visual MathLive input' : 'Edit raw LaTeX'}
            >
              {rawLatexMode ? 'Visual' : 'TeX'}
            </button>
            <button
              type="button"
              className="bg-surface border border-border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-semibold text-muted cursor-pointer hover:border-border-focus hover:text-main"
              onClick={addAnswerVariant}
            >
              + Variant
            </button>
          </div>
        </div>

        {spec.answers.map((ans, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            {rawLatexMode ? (
              <input
                type="text"
                value={ans}
                onChange={(e) => {
                  spec.answers[idx] = e.target.value;
                }}
                className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
                placeholder="e.g. 3x^2 + 2 or (x-3)(x+3)"
              />
            ) : (
              <MathFieldInput
                value={ans}
                onChange={(val) => {
                  spec.answers[idx] = val;
                }}
                placeholder="Type math..."
                compact={true}
              />
            )}
            {spec.answers.length > 1 && (
              <button
                type="button"
                className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px shrink-0 hover:text-status-error"
                onClick={() => removeAnswerVariant(idx)}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-[3px]">
        <span className="text-[9.5px] text-dim font-semibold">
          Variables (Optional, comma-separated, e.g. x, y, C)
        </span>
        <input
          type="text"
          value={spec.variables}
          onChange={(e) => {
            spec.variables = e.target.value;
          }}
          className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
          placeholder="Auto-detected if omitted"
        />
      </div>
    </div>
  );
});

export default MathSpecEditor;
