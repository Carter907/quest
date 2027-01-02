import { describe, expect, it } from 'vitest';
import type { graph } from '../models';
import { buildGuideOutline, findParentGuides } from './guideOutline';

const outline = (body: string, subGuides: [guide: string, segment: string][] = []) =>
  buildGuideOutline({
    body,
    sub_guides: subGuides.map(([guide, segment]) => ({ guide, segment }))
  });

describe('guide outline', () => {
  it('lists the main sections, without the title or smaller headings', () => {
    const { sections } = outline('# T\nintro\n## One\n### Detail\n## Two');
    expect(sections.map(({ line, title }) => [line, title])).toEqual([[3, 'One'], [5, 'Two']]);
  });

  it('works without a title, and with smaller headings only', () => {
    expect(outline('## One\n\n## Two').sections).toHaveLength(2);
    expect(outline('# T\n### One\n### Two').sections).toHaveLength(2);
  });

  it('ignores headings in code, and is empty without headings', () => {
    expect(outline('# T\n```\n## no\n```\n## Yes').sections.map((s) => s.title)).toEqual(['Yes']);
    expect(outline('just text').sections).toEqual([]);
    expect(outline('').sections).toEqual([]);
  });

  it('puts each sub-guide in the section it covers, however its segment is written', () => {
    const { sections, otherGuideIds } = outline('# T\nintro\n## One\na\n### Detail\nb\n## Two\nc', [
      ['One', '## One'],
      ['Small', '### Detail'],
      ['Later', '8'],
      ['Later', '7-8'],
      ['Start', '2'],
      ['Lost', '## Missing']
    ]);
    expect(sections.map((s) => s.guideIds)).toEqual([['One', 'Small'], ['Later']]);
    expect(otherGuideIds).toEqual(['Start', 'Lost']);
  });
});

describe('parent guides', () => {
  it('finds every guide that includes this one', () => {
    const guide = (id: string, ...subs: string[]) =>
      ({ id, sub_guides: subs.map((sub) => ({ guide: sub, segment: '1' })) }) as graph.GuideSummaryDTO;
    const guides = [guide('A', 'C'), guide('B', 'C', 'D'), guide('C')];
    expect(findParentGuides(guides, 'C')).toEqual(['A', 'B']);
    expect(findParentGuides(guides, 'A')).toEqual([]);
  });
});
