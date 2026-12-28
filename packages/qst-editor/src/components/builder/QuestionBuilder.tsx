import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import BuilderPreview from './BuilderPreview';
import ChoiceEditor from './ChoiceEditor';
import BlankEditor from './BlankEditor';
import NumericSpecEditor from './NumericSpecEditor';
import MathSpecEditor from './MathSpecEditor';
import SpellingSpecEditor from './SpellingSpecEditor';
import MatchingEditor from './MatchingEditor';
import OrderingEditor from './OrderingEditor';
import SavedItemsList from './SavedItemsList';
import { toFileBody } from '@qst/ui/stores/segments';
import SegmentHint, { SEGMENT_PLACEHOLDER } from '../guide/SegmentHint';

const NOTICE_STYLES = {
  info: 'bg-status-info/10 text-status-info border border-status-info/30',
  success: 'bg-status-success/10 text-status-success border border-status-success/30',
  error: 'bg-status-error/10 text-status-error border border-status-error/30'
} as const;

const QuestionBuilder = observer(function QuestionBuilder() {
  const studio = useStudio();
  const [builderPreviewMode, setBuilderPreviewMode] = useState(false);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="px-2.5 py-1.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="field-label">Author</span>
          <span className="text-[10px] font-mono text-muted bg-surface border border-border px-1.5 py-px rounded-[3px] select-text">
            {studio.builder.editingItemId ? `Editing ${studio.builder.editingItemId}` : 'New'}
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
          {(studio.builder.editingItemId || studio.builder.itemPrompt.trim() !== '') && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => studio.builder.resetBuilderForm()}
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
            <span>{studio.selectedGuide?.scope}</span>
          </div>
          <input
            type="text"
            aria-label="Target segment"
            className="input-field py-1 text-xs font-mono"
            value={studio.builder.targetSegment}
            onChange={(e) => studio.builder.setItemSegment(e.target.value)}
            placeholder={SEGMENT_PLACEHOLDER}
            title="Type lines, ## headings or @markers, or select lines in the guide"
          />
          <SegmentHint
            fileBody={toFileBody(studio.selectedGuide?.body)}
            segment={studio.builder.targetSegment}
            allowWholeGuide
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="item-type-select" className="field-label">
            Question Type
          </label>
          <select
            id="item-type-select"
            className="input-field py-1.5 text-xs cursor-pointer"
            value={studio.builder.itemType}
            onChange={(e) => studio.builder.changeItemType(e.target.value)}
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

        {studio.builder.builderNotice && (
          <div
            className={`px-2.5 py-1.5 rounded-[4px] text-xs flex justify-between items-center gap-2 select-text ${NOTICE_STYLES[studio.builder.builderNotice.type]}`}
          >
            <span>{studio.builder.builderNotice.text}</span>
            <button
              type="button"
              className="bg-transparent border-none text-inherit cursor-pointer text-[11px] underline px-0.5 shrink-0"
              onClick={() => {
                studio.builder.builderNotice = null;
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
                value={studio.builder.itemTitle}
                onChange={(e) => {
                  studio.builder.itemTitle = e.target.value;
                }}
                className="input-field py-1.5 text-xs"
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
                value={studio.builder.itemPrompt}
                onChange={(e) => {
                  studio.builder.itemPrompt = e.target.value;
                }}
                className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                placeholder={
                  studio.builder.itemType === 'fill_in_the_blank'
                    ? 'Stem with tokens like [b1] or [d1]...'
                    : 'Enter question stem...'
                }
              />
            </div>

            {studio.builder.itemType === 'multiple_choice' ||
            studio.builder.itemType === 'true_false' ||
            studio.builder.itemType === 'multiple_answers' ? (
              <ChoiceEditor />
            ) : studio.builder.itemType === 'fill_in_the_blank' ? (
              <BlankEditor />
            ) : studio.builder.itemType === 'numerical' ? (
              <>
                <NumericSpecEditor spec={studio.builder.itemNumeric} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="item-num-solution-input" className="field-label">
                    Worked Solution (Optional, Markdown &amp; $LaTeX$)
                  </label>
                  <textarea
                    id="item-num-solution-input"
                    rows={3}
                    value={studio.builder.itemSolution}
                    onChange={(e) => {
                      studio.builder.itemSolution = e.target.value;
                    }}
                    className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                    placeholder="Step-by-step derivation revealed after checking..."
                  />
                </div>
              </>
            ) : studio.builder.itemType === 'math_expression' ? (
              <>
                <MathSpecEditor spec={studio.builder.itemMath} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="item-math-solution-input" className="field-label">
                    Worked Solution (Optional, Markdown &amp; $LaTeX$)
                  </label>
                  <textarea
                    id="item-math-solution-input"
                    rows={3}
                    value={studio.builder.itemSolution}
                    onChange={(e) => {
                      studio.builder.itemSolution = e.target.value;
                    }}
                    className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                    placeholder="Step-by-step derivation revealed after checking..."
                  />
                </div>
              </>
            ) : studio.builder.itemType === 'spelling' ? (
              <>
                <SpellingSpecEditor spec={studio.builder.itemSpelling} />
                <div className="flex flex-col gap-1">
                  <label htmlFor="item-spelling-solution-input" className="field-label">
                    Explanation / Note (Optional, Markdown &amp; $LaTeX$)
                  </label>
                  <textarea
                    id="item-spelling-solution-input"
                    rows={2}
                    value={studio.builder.itemSolution}
                    onChange={(e) => {
                      studio.builder.itemSolution = e.target.value;
                    }}
                    className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                    placeholder="Optional mnemonic or definition revealed after checking..."
                  />
                </div>
              </>
            ) : studio.builder.itemType === 'matching' ? (
              <MatchingEditor />
            ) : studio.builder.itemType === 'ordering' ? (
              <OrderingEditor />
            ) : studio.builder.itemType === 'essay' ? (
              <div className="flex flex-col gap-1">
                <label htmlFor="item-solution-input" className="field-label">
                  Reference Solution / Grading Rubric (Optional)
                </label>
                <textarea
                  id="item-solution-input"
                  rows={3}
                  value={studio.builder.itemSolution}
                  onChange={(e) => {
                    studio.builder.itemSolution = e.target.value;
                  }}
                  className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
                  placeholder="Reference explanation or solution points for grading..."
                />
              </div>
            ) : null}
          </>
        )}

        {studio.builder.conflict && (
          <div className="px-2.5 py-2 bg-status-warn/10 border border-status-warn/30 rounded-[4px] flex flex-col gap-2 text-xs">
            <span className="text-status-warn font-medium">
              {studio.builder.conflict.current
                ? 'This question was modified externally on disk. Your edits won’t be saved until you choose a version.'
                : 'This question was deleted on disk. If you keep your edits, saving adds it again.'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm h-6 text-[11px]"
                onClick={() => studio.builder.reloadItemFromDisk()}
              >
                {studio.builder.conflict.current ? 'Reload from Disk' : 'Discard Edits'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm h-6 text-[11px]"
                onClick={() => studio.builder.keepLocalItem()}
              >
                Keep Local Edits
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary w-full py-2 h-auto text-xs font-semibold"
          onClick={() => void studio.builder.saveItem()}
          disabled={studio.builder.saving || Boolean(studio.builder.conflict)}
        >
          {studio.builder.editingItemId ? `Update ${studio.builder.editingItemId}` : 'Save Question'}
        </button>

        <SavedItemsList />
      </div>
    </div>
  );
});

export default QuestionBuilder;
