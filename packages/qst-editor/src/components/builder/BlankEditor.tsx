import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import NumericSpecEditor from './NumericSpecEditor';
import MathSpecEditor from './MathSpecEditor';

const BlankEditor = observer(function BlankEditor() {
  const studio = useStudio();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center">
        <span className="field-label">Blanks Configuration (e.g. [b1], [d1])</span>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={() => studio.builder.addBlank()}
        >
          + Blank
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {studio.builder.itemBlanks.map((blank, bIdx) => (
          <div
            key={bIdx}
            className="bg-card border border-border rounded-[3px] px-2 py-1.5 flex flex-col gap-[5px]"
          >
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1">
                <span className="field-label">Token:</span>
                <input
                  type="text"
                  value={blank.token}
                  onChange={(e) => {
                    blank.token = e.target.value;
                  }}
                  className="w-[50px] bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main font-mono focus:outline-none focus:border-border-focus"
                  placeholder="b1"
                />
              </div>
              <select
                value={blank.type}
                onChange={(e) => {
                  blank.type = e.target.value as 'text' | 'dropdown' | 'numeric' | 'math';
                }}
                className="flex-1 bg-card border border-border rounded-[3px] px-1.5 py-[3px] text-[10px] text-main focus:outline-none focus:border-border-focus"
              >
                <option value="text">Text Entry</option>
                <option value="dropdown">Dropdown</option>
                <option value="numeric">Numeric</option>
                <option value="math">Math Expression</option>
              </select>
              <button
                type="button"
                className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px enabled:hover:text-status-error disabled:opacity-40 disabled:cursor-not-allowed"
                disabled={studio.builder.itemBlanks.length <= 1}
                onClick={() => studio.builder.removeBlank(bIdx)}
              >
                Remove
              </button>
            </div>

            {blank.type === 'dropdown' ? (
              <div className="flex flex-col gap-1 pt-1 border-t border-dashed border-border">
                <div className="flex justify-between items-center">
                  <span className="field-label">Options:</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => studio.builder.addBlankOption(bIdx)}
                  >
                    + Option
                  </button>
                </div>
                {blank.options.map((opt, oIdx) => (
                  <div key={oIdx} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name={`blank_correct_${bIdx}`}
                      checked={blank.correct === opt && opt !== ''}
                      onChange={() => {
                        blank.correct = opt;
                      }}
                    />
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        if (blank.correct === opt) {
                          blank.correct = nextVal;
                        }
                        blank.options[oIdx] = nextVal;
                      }}
                      className="flex-1 bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
                      placeholder="Option text..."
                    />
                    <button
                      type="button"
                      className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px enabled:hover:text-status-error disabled:opacity-40 disabled:cursor-not-allowed"
                      disabled={blank.options.length <= 2}
                      onClick={() => studio.builder.removeBlankOption(bIdx, oIdx)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : blank.type === 'numeric' ? (
              <NumericSpecEditor spec={blank.numeric} compact={true} />
            ) : blank.type === 'math' ? (
              <MathSpecEditor spec={blank.math} compact={true} />
            ) : (
              <div className="flex flex-col gap-1 pt-1 border-t border-dashed border-border">
                <div className="flex justify-between items-center">
                  <span className="field-label">Acceptable Answers:</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => studio.builder.addBlankAnswer(bIdx)}
                  >
                    + Answer
                  </button>
                </div>
                {blank.answers.map((ans, aIdx) => (
                  <div key={aIdx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={ans}
                      onChange={(e) => {
                        blank.answers[aIdx] = e.target.value;
                      }}
                      className="flex-1 bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
                      placeholder="Acceptable string..."
                    />
                    <button
                      type="button"
                      className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px enabled:hover:text-status-error disabled:opacity-40 disabled:cursor-not-allowed"
                      disabled={blank.answers.length <= 1}
                      onClick={() => studio.builder.removeBlankAnswer(bIdx, aIdx)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

export default BlankEditor;
