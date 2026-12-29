import { observer } from 'mobx-react-lite';
import MarkdownView from '@qst/ui/components/shared/MarkdownView';
import { useStudio } from '../useStudio';

/** What the solution is called for each type, matching the heading that learners see. */
function solutionText(type: string): { label: string; heading: string; placeholder: string } {
  if (type === 'numerical' || type === 'math_expression') {
    return {
      label: 'Worked Solution (Optional, Markdown & $LaTeX$)',
      heading: 'Worked Solution:',
      placeholder: 'Step-by-step derivation revealed after checking...'
    };
  }
  if (type === 'essay') {
    return {
      label: 'Reference Solution / Grading Rubric (Optional)',
      heading: 'Reference Solution / Rubric:',
      placeholder: 'Reference explanation or solution points for grading...'
    };
  }
  return {
    label: 'Explanation (Optional, Markdown & $LaTeX$)',
    heading: 'Explanation:',
    placeholder: 'Why the answer is right, revealed after checking...'
  };
}

const SolutionEditor = observer(function SolutionEditor() {
  const { builder } = useStudio();
  const { label, placeholder } = solutionText(builder.itemType);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="item-solution-input" className="field-label">
        {label}
      </label>
      <textarea
        id="item-solution-input"
        rows={3}
        value={builder.itemSolution}
        onChange={(e) => {
          builder.itemSolution = e.target.value;
        }}
        className="w-full bg-card border border-border rounded-[4px] px-2 py-1.5 text-xs text-main resize-y font-inherit focus:outline-none focus:border-accent"
        placeholder={placeholder}
      />
    </div>
  );
});

export const SolutionPreview = observer(function SolutionPreview() {
  const { builder } = useStudio();
  if (!builder.itemSolution.trim()) return null;
  return (
    <div className="bg-surface border border-border rounded-[3px] p-2 text-[11px]">
      <span className="field-label">{solutionText(builder.itemType).heading}</span>
      <MarkdownView source={builder.itemSolution} className="qst-prose mt-1" />
    </div>
  );
});

export default SolutionEditor;
