import type { graph } from '@qst/ui/models';

/** Where a newcomer should begin: the first tour's first guide, or else the graph's first guide. */
export function findStartGuideId(g: graph.GraphDTO): string {
  const known = new Set(g.guides.map((guide) => guide.id));
  const toured = g.tours.flatMap((tour) => tour.guides || []).find((id) => known.has(id));
  return toured ?? g.guides[0]?.id ?? '';
}

export function pluralize(count: number, noun: string, plural = `${noun}s`): string {
  return `${count} ${count === 1 ? noun : plural}`;
}

/** Such as "32 guides (26 concept, 6 topic)", with scopes in the manifest's order. */
export function describeGuides(g: graph.GraphDTO): string {
  const total = pluralize(g.guides.length, 'guide');
  const byScope = g.scopes
    .map((scope) => ({
      scope,
      count: g.guides.filter((guide) => guide.scope === scope).length
    }))
    .filter(({ count }) => count > 0);
  if (byScope.length < 2) return total;
  return `${total} (${byScope.map(({ scope, count }) => `${count} ${scope}`).join(', ')})`;
}
