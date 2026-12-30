import type { GraphSummary } from './api';
import { graphPath, studioPath } from './routes';

const RECENT_COUNT = 5;

/** What `qst new` writes until the author changes it. Matches internal/graph/mutations.go in the qst repository. */
const STARTER_TITLE = 'Your New Knowledge';
const STARTER_DESCRIPTION = 'What can you say about this knowledge?';

/** One folder's graphs. The name is empty for graphs directly in the library. */
export interface GraphSection {
  folder: string;
  graphs: GraphSummary[];
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** The graph's own title, or its folder's name if it has none yet or can't be read. */
export function graphTitle({ title, name }: GraphSummary): string {
  const own = title.trim();
  return own && own !== STARTER_TITLE && own !== name ? own : name.slice(name.lastIndexOf('/') + 1);
}

export function graphDescription({ description }: GraphSummary): string {
  const own = description.trim();
  return own === STARTER_DESCRIPTION ? '' : own;
}

/** Where the graph opens. Empty if it can't. */
export function graphLink({ name, problem, can_edit }: GraphSummary): string {
  if (!problem) return graphPath(name);
  return can_edit ? studioPath(name) : '';
}

function byTitle(a: GraphSummary, b: GraphSummary): number {
  return collator.compare(graphTitle(a), graphTitle(b)) || collator.compare(a.name, b.name);
}

/** The graphs that were used last, newest first. */
export function recentGraphs(graphs: GraphSummary[]): GraphSummary[] {
  return graphs
    .filter((graph) => graph.last_used && graphLink(graph))
    .sort((a, b) => Date.parse(b.last_used) - Date.parse(a.last_used) || byTitle(a, b))
    .slice(0, RECENT_COUNT);
}

/** Every graph by title: first those directly in the library, then each folder's. */
export function groupGraphs(graphs: GraphSummary[]): GraphSection[] {
  const folders = new Map<string, GraphSummary[]>();
  for (const graph of [...graphs].sort(byTitle)) {
    folders.set(graph.folder, [...(folders.get(graph.folder) ?? []), graph]);
  }
  return [...folders]
    .map(([folder, inside]) => ({ folder, graphs: inside }))
    .sort((a, b) => Number(a.folder !== '') - Number(b.folder !== '') || collator.compare(a.folder, b.folder));
}

/**
 * The graphs that hold every word of the query, by title. Those with all of them in the title or folder come first, so
 * that "sql" finds SQL Basics before a graph that only mentions SQL. Next are those that also need their subjects, then
 * those that need their description.
 */
export function filterGraphs(graphs: GraphSummary[], query: string): GraphSummary[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const holds = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  const named: GraphSummary[] = [];
  const about: GraphSummary[] = [];
  const described: GraphSummary[] = [];
  for (const graph of [...graphs].sort(byTitle)) {
    const names = `${graphTitle(graph)}\n${graph.name}`;
    const withSubjects = `${names}\n${graph.subjects.join('\n')}`;
    if (holds(names)) named.push(graph);
    else if (holds(withSubjects)) about.push(graph);
    else if (holds(`${withSubjects}\n${graphDescription(graph)}`)) described.push(graph);
  }
  return [...named, ...about, ...described];
}

/** A short date, such as "Today", "Dec 21" or "Dec 21, 2025". */
export function describeDate(saved: string, now = new Date()): string {
  const date = new Date(saved);
  if (date.toDateString() === now.toDateString()) return 'Today';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric'
  });
}
