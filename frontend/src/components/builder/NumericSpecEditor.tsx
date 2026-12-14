import { observer } from 'mobx-react-lite';
import { formatNumericValue, parseNumericExpression } from '../../stores/numericGrading';
import type { EditableNumericSpec } from '../../stores/types';

interface NumericSpecEditorProps {
  spec: EditableNumericSpec;
  compact?: boolean;
}

const NumericSpecEditor = observer(function NumericSpecEditor({
  spec,
  compact = false
}: NumericSpecEditorProps) {
  const parsedVal = spec.value.trim() ? parseNumericExpression(spec.value) : null;
  const parsedMin = spec.min.trim() ? parseNumericExpression(spec.min) : null;
  const parsedMax = spec.max.trim() ? parseNumericExpression(spec.max) : null;

  return (
    <div
      className={
        compact
          ? 'flex flex-col gap-1.5 bg-transparent border-0 border-t border-dashed border-border rounded-none pt-1.5'
          : 'flex flex-col gap-2 bg-card border border-border rounded-[3px] p-2'
      }
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="field-label">Match Mode:</span>
        <div className="inline-flex border border-border rounded-[3px] overflow-hidden">
          <button
            type="button"
            className={`border-none text-[10px] px-[7px] py-[3px] cursor-pointer ${
              spec.mode === 'value'
                ? 'bg-accent text-dark font-semibold'
                : 'bg-surface text-dim'
            }`}
            onClick={() => {
              spec.mode = 'value';
            }}
          >
            Value & Tolerance
          </button>
          <button
            type="button"
            className={`border-none text-[10px] px-[7px] py-[3px] cursor-pointer ${
              spec.mode === 'range'
                ? 'bg-accent text-dark font-semibold'
                : 'bg-surface text-dim'
            }`}
            onClick={() => {
              spec.mode = 'range';
            }}
          >
            Min / Max Range
          </button>
        </div>
      </div>

      {spec.mode === 'value' ? (
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex flex-col gap-[3px] min-w-0">
            <span className="text-[9.5px] text-dim font-semibold">Target Value</span>
            <input
              type="text"
              value={spec.value}
              onChange={(e) => {
                spec.value = e.target.value;
              }}
              className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
              placeholder="e.g. 9.81 or pi/4"
            />
            {parsedVal && parsedVal.ok && parsedVal.isExpression && (
              <span className="text-[9.5px] text-muted font-mono">
                = {formatNumericValue(parsedVal.value)}
              </span>
            )}
            {parsedVal && !parsedVal.ok && !parsedVal.empty && (
              <span className="text-[9.5px] text-status-warn">{parsedVal.error}</span>
            )}
          </div>

          <div className="flex flex-col gap-[3px] min-w-0">
            <span className="text-[9.5px] text-dim font-semibold">Tolerance (Optional)</span>
            <div className="flex gap-1">
              <input
                type="text"
                value={spec.tolerance}
                onChange={(e) => {
                  spec.tolerance = e.target.value;
                }}
                className="flex-1 min-w-0 bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
                placeholder="0 (exact)"
              />
              <select
                value={spec.toleranceType}
                onChange={(e) => {
                  spec.toleranceType = e.target.value as 'absolute' | 'percent';
                }}
                className="w-[62px] shrink-0 bg-surface border border-border rounded-[3px] p-1 text-[10px] text-main focus:outline-none focus:border-border-focus"
              >
                <option value="absolute">± abs</option>
                <option value="percent">± %</option>
              </select>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex flex-col gap-[3px] min-w-0">
            <span className="text-[9.5px] text-dim font-semibold">Minimum (Inclusive)</span>
            <input
              type="text"
              value={spec.min}
              onChange={(e) => {
                spec.min = e.target.value;
              }}
              className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
              placeholder="e.g. 1.95"
            />
            {parsedMin && parsedMin.ok && parsedMin.isExpression && (
              <span className="text-[9.5px] text-muted font-mono">
                = {formatNumericValue(parsedMin.value)}
              </span>
            )}
            {parsedMin && !parsedMin.ok && !parsedMin.empty && (
              <span className="text-[9.5px] text-status-warn">{parsedMin.error}</span>
            )}
          </div>

          <div className="flex flex-col gap-[3px] min-w-0">
            <span className="text-[9.5px] text-dim font-semibold">Maximum (Inclusive)</span>
            <input
              type="text"
              value={spec.max}
              onChange={(e) => {
                spec.max = e.target.value;
              }}
              className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
              placeholder="e.g. 2.05"
            />
            {parsedMax && parsedMax.ok && parsedMax.isExpression && (
              <span className="text-[9.5px] text-muted font-mono">
                = {formatNumericValue(parsedMax.value)}
              </span>
            )}
            {parsedMax && !parsedMax.ok && !parsedMax.empty && (
              <span className="text-[9.5px] text-status-warn">{parsedMax.error}</span>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-1.5">
        <div className="flex flex-col gap-[3px] min-w-0">
          <span className="text-[9.5px] text-dim font-semibold">Unit Suffix (Optional, KaTeX)</span>
          <input
            type="text"
            value={spec.unit}
            onChange={(e) => {
              spec.unit = e.target.value;
            }}
            className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
            placeholder={'e.g. $\\text{m/s}^2$'}
          />
        </div>
        <div className="flex flex-col gap-[3px] min-w-0">
          <span className="text-[9.5px] text-dim font-semibold">
            Display Answer (Optional, KaTeX)
          </span>
          <input
            type="text"
            value={spec.displayAnswer}
            onChange={(e) => {
              spec.displayAnswer = e.target.value;
            }}
            className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
            placeholder={'e.g. $\\frac{\\pi}{4}$'}
          />
        </div>
      </div>
    </div>
  );
});

export default NumericSpecEditor;
