import { observer } from 'mobx-react-lite';
import type { EditableSpellingSpec } from '../../stores/types';

interface SpellingSpecEditorProps {
  spec: EditableSpellingSpec;
}

const SpellingSpecEditor = observer(function SpellingSpecEditor({
  spec
}: SpellingSpecEditorProps) {
  const answerLen = Array.from(spec.answer.trim()).length;
  const maskLen = Array.from(spec.mask.trim()).length;

  function addAcceptedAnswer() {
    spec.acceptedAnswers = [...spec.acceptedAnswers, ''];
  }

  function removeAcceptedAnswer(idx: number) {
    spec.acceptedAnswers = spec.acceptedAnswers.filter((_, i) => i !== idx);
  }

  return (
    <div className="flex flex-col gap-2 bg-card border border-border rounded-[3px] p-2">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-1.5">
          <label htmlFor="spelling-answer-input" className="text-[9.5px] text-dim font-semibold">
            Target Word / Phrase
          </label>
          {answerLen > 0 && (
            <span className="text-[9px] font-mono text-dim">{answerLen} chars</span>
          )}
        </div>
        <input
          id="spelling-answer-input"
          type="text"
          value={spec.answer}
          onChange={(e) => {
            spec.answer = e.target.value;
          }}
          className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
          placeholder="e.g. mitochondria"
        />
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-1.5">
          <label htmlFor="spelling-mask-input" className="text-[9.5px] text-dim font-semibold">
            Explicit Mask (Optional)
          </label>
          {maskLen > 0 && (
            <span
              className={`text-[9px] font-mono ${
                answerLen > 0 && maskLen !== answerLen ? 'text-status-error' : 'text-dim'
              }`}
            >
              {maskLen}/{answerLen} chars
            </span>
          )}
        </div>
        <input
          id="spelling-mask-input"
          type="text"
          value={spec.mask}
          onChange={(e) => {
            spec.mask = e.target.value;
          }}
          className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
          placeholder="e.g. m_t_ch_ndr_a (leave blank to auto-mask)"
        />
        <span className="text-[9.5px] text-dim leading-[1.35]">
          Use <code>_</code> for hidden letters. Leave blank to randomly reveal characters each attempt.
        </span>
      </div>

      {spec.mask.trim() === '' && (
        <div className="flex flex-col gap-1">
          <label htmlFor="spelling-ratio-input" className="text-[9.5px] text-dim font-semibold">
            Auto-Mask Reveal Ratio (Optional, 0–1)
          </label>
          <input
            id="spelling-ratio-input"
            type="text"
            value={spec.revealRatio}
            onChange={(e) => {
              spec.revealRatio = e.target.value;
            }}
            className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
            placeholder="0.35 (default ~35% of letters revealed)"
          />
        </div>
      )}

      <label className="inline-flex items-center gap-1.5 text-[10.5px] text-muted cursor-pointer select-none pt-0.5">
        <input
          type="checkbox"
          checked={spec.caseSensitive}
          onChange={(e) => {
            spec.caseSensitive = e.target.checked;
          }}
          className="accent-accent cursor-pointer"
        />
        <span>Case-sensitive grading</span>
      </label>

      <div className="flex flex-col gap-[5px] pt-1 border-t border-border/60">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[9.5px] text-dim font-semibold">
            Alternate Accepted Spellings (Optional)
          </span>
          <button
            type="button"
            className="bg-surface border border-border rounded-[3px] px-1.5 py-0.5 text-[9.5px] font-semibold text-muted cursor-pointer hover:border-border-focus hover:text-main"
            onClick={addAcceptedAnswer}
          >
            + Alternate
          </button>
        </div>

        {spec.acceptedAnswers.map((alt, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <input
              type="text"
              value={alt}
              onChange={(e) => {
                spec.acceptedAnswers[idx] = e.target.value;
              }}
              className="w-full bg-surface border border-border rounded-[3px] px-1.5 py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
              placeholder="e.g. colour"
            />
            <button
              type="button"
              className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-[11px] px-1"
              onClick={() => removeAcceptedAnswer(idx)}
              title="Remove alternate spelling"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  );
});

export default SpellingSpecEditor;
