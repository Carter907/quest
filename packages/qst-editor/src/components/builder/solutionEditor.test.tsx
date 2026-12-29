import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QstProvider } from '@qst/ui/backend';
import BuilderPreview from './BuilderPreview';
import QuestionBuilder from './QuestionBuilder';
import { BuilderStore } from '../../stores/builderStore';

const headings: Record<string, string> = {
  multiple_choice: 'Explanation:',
  true_false: 'Explanation:',
  multiple_answers: 'Explanation:',
  fill_in_the_blank: 'Explanation:',
  numerical: 'Worked Solution:',
  math_expression: 'Worked Solution:',
  spelling: 'Explanation:',
  matching: 'Explanation:',
  ordering: 'Explanation:',
  essay: 'Reference Solution / Rubric:'
};

function render(node: ReactElement, type: string, solution: string) {
  const builder = new BuilderStore({ getActiveSegment: () => 'ALL' } as any);
  builder.changeItemType(type);
  builder.itemSolution = solution;
  const studio = { builder, quizItems: [], layout: { theme: 'light' } };
  return renderToStaticMarkup(
    <QstProvider store={studio as any} backend={{ capabilities: { mathliveFontsDir: '' } } as any}>
      {node}
    </QstProvider>
  );
}

describe('the solution of a question', () => {
  it.each(Object.entries(headings))('can be edited and previewed for %s', (type, heading) => {
    const form = render(<QuestionBuilder />, type, 'Because **so**');
    expect(form.match(/id="item-solution-input"/g)).toHaveLength(1);
    expect(form).toContain('Because **so**</textarea>');

    const preview = render(<BuilderPreview />, type, 'Because **so**');
    expect(preview).toContain(heading);
    expect(preview.match(/<strong>so<\/strong>/g)).toHaveLength(1);
    expect(render(<BuilderPreview />, type, ' ')).not.toContain(heading);
  });
});
