import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import BuilderPreview from './BuilderPreview';
import ChoiceEditor from './ChoiceEditor';
import BlankEditor from './BlankEditor';
import NumericSpecEditor from './NumericSpecEditor';
import MathSpecEditor from './MathSpecEditor';
import SpellingSpecEditor from './SpellingSpecEditor';
import MatchingEditor from './MatchingEditor';
import OrderingEditor from './OrderingEditor';
import SavedItemsList from './SavedItemsList';

const NOTICE_STYLES = {
  info: 'bg-status-info/10 text-status-info border border-status-info/30',
  success: 'bg-status-success/10 text-status-success border border-status-success/30',
  error: 'bg-status-error/10 text-status-error border border-status-error/30'
} as const;

const QuestionBuilder = observer(function QuestionBuilder() {
  const [builderPreviewMode, setBuilderPreviewMode] = useState(false);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-2.5 py-1.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="field-label">Author</span>
          <span className="text-[10px] font-mono text-muted bg-surface border border-border px-1.5 py-px rounded-[3px] select-text">
            {studio.editingItemId ? `Editing ${studio.editingItemId}` : 'New'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className={`btn btn-secondary btn-sm ${builderPreviewMode ? 'btn-active-toggle' : ''}`}
            onClick={() => setBuilderPreviewMode((prev) => !prev)}
            title="Toggle Preview"
          >
            {builderPreviewMode ? 'Edit Form' : 'Preview'}
          </button>
          {(studio.editingItemId || studio.itemPrompt.trim() !== '') && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => studio.resetBuilderForm()}
            >
              New
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2.5 flex flex-col gap-2.5">
        <div className="flex flex-col gap-1">
          <span className="field-label">Target Segment</span>
          <div className="inline-flex items-center gap-1.5 bg-card border border-border rounded-[4px] px-2 py-1 text-[11px] text-muted flex-wrap select-text">
            <span>{studio.selectedGuideId}</span>
            <span className="text-border">/</span>
            <span>Lines {studio.getActiveSegment()}</span>
            <span className="text-border">/</span>
            <span>{studio.selectedGuide?.scope}</span>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="item-type-select" className="field-label">
            Question Type
          </label>
          <select
            id="item-type-select"
            className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main cursor-pointer focus:outline-none focus:border-accent"
            value={studio.itemType}
            onChange={(e) => studio.changeItemType(e.target.value)}
          >
            <option value="multiple_choice">Multiple Choice (Single Select)</option>
            <option value="multiple_answers">Multiple Answers (Multi-Select)</option>
            <option value="true_false">True / False</option>
            <option value="fill_in_the_blank">
              Fill in the Blank (Text, Dropdown, Numeric, Math)
            </option>
            <option value="numerical">Numerical (Exact, Tolerance, or Range)</option>
            <option value="math_expression">Math Expression (Symbolic / MathLive)</option>
            <option value="spelling">Spelling / Vocab (Masked Word)</option>
            <option value="matching">Matching (Pairs &amp; Distractors)</option>
            <option value="ordering">Ordering (Sequencing)</option>
            <option value="essay">Essay / Open Response</option>
          </select>
        </div>

        {studio.builderNotice && (
          <div
            className={`px-2.5 py-1.5 rounded-[4px] text-xs flex justify-between items-center gap-2 select-text ${NOTICE_STYLES[studio.builderNotice.type]}`}
          >
            <span>{studio.builderNotice.text}</span>
            <button
              type="button"
              className="bg-transparent border-none text-inherit cursor-pointer text-[11px] underline px-0.5 shrink-0"
              onClick={() => {
                studio.builderNotice = null;
              }}
              title="Dismiss notice"
            >
              Dismiss
            </button>
          </div>
        )}

        {builderPreviewMode ? (
          <BuilderPreview />
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor="item-title-input" className="field-label">
                Question Title
              </label>
              <input
                id="item-title-input"
                type="text"
                value={studio.itemTitle}
                onChange={(e) => {
                  studio.itemTitle = e.target.value;
                }}
                className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main focus:outline-none focus:border-accent"
                placeholder="Concept title (optional)..."
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="item-prompt-input" className="field-label">
                Question Prompt (Markdown &amp; $LaTeX$ supported)
              </label>
              <textarea
                id="item-prompt-input"
                rows={3}
                value={studio.itemPrompt}
                onChange={(e) => {
                  studio.itemPrompt = e.target.value;
                }}
                className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                placeholder={
                  studio.itemType === 'fill_in_the_blank'
                    ? 'Stem with tokens like [b1] or [d1]...'
                    : 'Enter question stem...'
                }
              />
            </div>

            {studio.itemType === 'multiple_choice' ||
            studio.itemType === 'true_false' ||
            studio.itemType === 'multiple_answers' ? (
              <ChoiceEditor />
            ) : studio.itemType === 'fill_in_the_blank' ? (
              <BlankEditor />
            ) : studio.itemType === 'numerical' ? (
              <>
                <NumericSpecEditor spec={studio.itemNumeric} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="item-num-solution-input" className="field-label">
                    Worked Solution (Optional, Markdown &amp; $LaTeX$)
                  </label>
                  <textarea
                    id="item-num-solution-input"
                    rows={3}
                    value={studio.itemSolution}
                    onChange={(e) => {
                      studio.itemSolution = e.target.value;
                    }}
                    className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                    placeholder="Step-by-step derivation revealed after checking..."
                  />
                </div>
              </>
            ) : studio.itemType === 'math_expression' ? (
              <>
                <MathSpecEditor spec={studio.itemMath} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="item-math-solution-input" className="field-label">
                    Worked Solution (Optional, Markdown &amp; $LaTeX$)
                  </label>
                  <textarea
                    id="item-math-solution-input"
                    rows={3}
                    value={studio.itemSolution}
                    onChange={(e) => {
                      studio.itemSolution = e.target.value;
                    }}
                    className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                    placeholder="Step-by-step derivation revealed after checking..."
                  />
                </div>
              </>
            ) : studio.itemType === 'spelling' ? (
              <>
                <SpellingSpecEditor spec={studio.itemSpelling} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="item-spelling-solution-input" className="field-label">
                    Explanation / Note (Optional, Markdown &amp; $LaTeX$)
                  </label>
                  <textarea
                    id="item-spelling-solution-input"
                    rows={2}
                    value={studio.itemSolution}
                    onChange={(e) => {
                      studio.itemSolution = e.target.value;
                    }}
                    className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                    placeholder="Optional mnemonic or definition revealed after checking..."
                  />
                </div>
              </>
            ) : studio.itemType === 'matching' ? (
              <MatchingEditor />
            ) : studio.itemType === 'ordering' ? (
              <OrderingEditor />
            ) : studio.itemType === 'essay' ? (
              <div className="flex flex-col gap-1">
                <label htmlFor="item-solution-input" className="field-label">
                  Reference Solution / Grading Rubric (Optional)
                </label>
                <textarea
                  id="item-solution-input"
                  rows={3}
                  value={studio.itemSolution}
                  onChange={(e) => {
                    studio.itemSolution = e.target.value;
                  }}
                  className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                  placeholder="Reference explanation or solution points for grading..."
                />
              </div>
            ) : null}
          </>
        )}

        <button
          type="button"
          className="btn btn-primary w-full py-2 h-auto text-xs font-semibold"
          onClick={() => void studio.saveItem()}
        >
          {studio.editingItemId ? `Update ${studio.editingItemId}` : 'Save Question'}
        </button>

        <SavedItemsList />
      </div>
    </div>
  );
});

export default QuestionBuilder;
