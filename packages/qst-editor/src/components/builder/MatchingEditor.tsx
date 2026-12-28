import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';

const MatchingEditor = observer(function MatchingEditor() {
  const studio = useStudio();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center">
        <span className="field-label">Matching Pairs</span>
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={() => studio.builder.addMatchingPair()}
        >
          + Pair
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {studio.builder.itemPairs.map((pair, pIdx) => (
          <div
            key={pIdx}
            className="bg-card border border-border rounded-[3px] px-2 py-1.5 flex flex-row items-center gap-1.5"
          >
            <input
              type="text"
              value={pair.prompt}
              onChange={(e) => {
                pair.prompt = e.target.value;
              }}
              className="flex-1 min-w-0 bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
              placeholder="Prompt (Left)..."
            />
            <span className="text-dim font-bold">→</span>
            <input
              type="text"
              value={pair.target}
              onChange={(e) => {
                pair.target = e.target.value;
              }}
              className="flex-1 min-w-0 bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
              placeholder="Target Match (Right)..."
            />
            <button
              type="button"
              className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px shrink-0 enabled:hover:text-status-error disabled:opacity-40 disabled:cursor-not-allowed"
              disabled={studio.builder.itemPairs.length <= 2}
              onClick={() => studio.builder.removeMatchingPair(pIdx)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-1 mt-1.5">
        <div className="flex justify-between items-center">
          <span className="field-label">Unmatched Distractors (Optional)</span>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => studio.builder.addDistractor()}
          >
            + Distractor
          </button>
        </div>
        {studio.builder.itemDistractors.map((dist, dIdx) => (
          <div key={dIdx} className="flex items-center gap-1.5">
            <input
              type="text"
              value={dist}
              onChange={(e) => {
                studio.builder.itemDistractors[dIdx] = e.target.value;
              }}
              className="flex-1 bg-card border border-border rounded-[3px] px-[7px] py-[5px] text-[11px] text-main focus:outline-none focus:border-border-focus"
              placeholder="Distractor option..."
            />
            <button
              type="button"
              className="bg-transparent border-none text-dim cursor-pointer text-[10px] px-[3px] py-px hover:text-status-error"
              onClick={() => studio.builder.removeDistractor(dIdx)}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
    </div>
  );
});

export default MatchingEditor;
