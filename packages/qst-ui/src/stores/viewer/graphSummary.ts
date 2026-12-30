import type { graph } from '../../models';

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

/** Such as "Ada, Ben and Cy". */
export function joinNames(names: string[]): string {
  return new Intl.ListFormat('en-GB').format(names);
}

/** Such as "Subjects: Mathematics, Data and AI". A comma keeps names that contain "and" apart. */
export function describeSubjects(subjects: string[]): string {
  return `${subjects.length === 1 ? 'Subject' : 'Subjects'}: ${subjects.join(', ')}`;
}
