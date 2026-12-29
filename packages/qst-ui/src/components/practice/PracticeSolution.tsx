import MarkdownView from '../shared/MarkdownView';

interface PracticeSolutionProps {
  source?: string;
  checked: boolean;
}

/** Shows the author's solution once an answer has been checked, whether it was right or wrong. */
export default function PracticeSolution({ source, checked }: PracticeSolutionProps) {
  if (!checked || !source) return null;
  return (
    <div className="bg-card border border-border rounded p-2.5 flex flex-col gap-1.5">
      <span className="field-label">Explanation:</span>
      <MarkdownView source={source} className="qst-prose" />
    </div>
  );
}
