import type { graph } from '../models';
import { listHeadings, segmentToRanges, toFileBody } from './segments';

export interface OutlineSection {
  line: number;
  title: string;
  /** Guides that cover this section in full. */
  guideIds: string[];
}

export interface GuideOutline {
  sections: OutlineSection[];
  /** Sub-guides whose lines aren't in any section. */
  otherGuideIds: string[];
}

/** A guide's main sections, with the sub-guide that each one sums up. */
export function buildGuideOutline(
  guide: Pick<graph.GuideDetailDTO, 'body' | 'sub_guides'>
): GuideOutline {
  const body = toFileBody(guide.body);
  const headings = listHeadings(body);
  if (headings[0]?.level === 1) headings.shift(); // the guide's title
  const level = Math.min(...headings.map((heading) => heading.level));
  const sections: OutlineSection[] = headings
    .filter((heading) => heading.level === level)
    .map(({ line, text }) => ({ line, title: text, guideIds: [] }));

  const otherGuideIds: string[] = [];
  for (const { guide: id, segment } of guide.sub_guides ?? []) {
    const start = segmentToRanges(body, segment)[0]?.start ?? 0;
    const ids = sections.filter((section) => section.line <= start).at(-1)?.guideIds ?? otherGuideIds;
    if (!ids.includes(id)) ids.push(id);
  }
  return { sections, otherGuideIds };
}

/** The guides that include this one as a sub-guide. */
export function findParentGuides(guides: readonly graph.GuideSummaryDTO[], id: string): string[] {
  return guides
    .filter((guide) => guide.id !== id && guide.sub_guides?.some((sub) => sub.guide === id))
    .map((guide) => guide.id);
}
