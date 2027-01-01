// The archive's list of graphs, made by `quest build --library`. Its text comes from many authors, so this file checks
// everything it reads, and components must show the values as plain text.

/** The website that holds the graphs and graphs.json. */
export const STUDY = import.meta.env.DEV ? '/study/' : 'https://study.qstweb.org/';

/** The schema_version in packages/bundle/library.go. New fields don't change it. */
const SCHEMA_VERSION = 1;

/** The same rule as IsGraphAddress in packages/bundle/library.go. */
const FOLDER = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const LICENSE_SITE = 'https://creativecommons.org/';

const TIMEOUT_MS = 15_000;

export interface Graph {
  folder: string;
  title: string;
  description: string;
  subjects: string[];
  authors: string[];
  /** The address is empty if the license has none that is safe to link to. */
  license: { name: string; url: string } | null;
  guideCount: number;
  questionCount: number;
}

export interface SubjectGroup {
  name: string;
  /** The heading's id, for links to it. */
  id: string;
  graphs: Graph[];
}

/** Downloads the list. Throws if it can't be reached or isn't a list of graphs. */
export async function loadGraphs(signal: AbortSignal): Promise<Graph[]> {
  const response = await fetch(`${STUDY}graphs.json`, {
    cache: 'no-cache', // ask whether it changed, so that new graphs appear at once
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
  });
  if (!response.ok) throw new Error(`graphs.json: HTTP ${response.status}`);
  return parseLibrary(await response.json());
}

/** Checks the list. A graph that can't be shown is left out, so that it doesn't hide the others. */
export function parseLibrary(list: unknown): Graph[] {
  if (!isRecord(list) || list.schema_version !== SCHEMA_VERSION || !Array.isArray(list.graphs)) {
    throw new Error("graphs.json isn't a list of graphs that this page can read");
  }
  const graphs = new Map<string, Graph>();
  for (const value of list.graphs) {
    const graph = parseGraph(value);
    if (graph && !graphs.has(graph.folder)) graphs.set(graph.folder, graph);
  }
  // Otherwise the page would say that the archive is empty.
  if (list.graphs.length > 0 && graphs.size === 0) throw new Error('graphs.json has no graph that can be shown');
  return [...graphs.values()].sort((a, b) => compare(a.title, b.title));
}

function parseGraph(value: unknown): Graph | null {
  if (!isRecord(value) || typeof value.folder !== 'string' || !FOLDER.test(value.folder)) return null;
  return {
    folder: value.folder,
    title: plainText(value.title) || value.folder,
    description: plainText(value.description),
    subjects: textList(value.subjects),
    authors: textList(value.authors),
    license: parseLicense(value.license),
    guideCount: parseCount(value.guide_count),
    questionCount: parseCount(value.question_count)
  };
}

function parseLicense(value: unknown): Graph['license'] {
  if (!isRecord(value)) return null;
  const name = plainText(value.name);
  if (!name) return null;
  const url = typeof value.url === 'string' && value.url.startsWith(LICENSE_SITE) ? value.url : '';
  return { name, url };
}

/** The graph's own website. */
export function graphAddress({ folder }: Graph): string {
  return `${STUDY}${folder}/`;
}

/**
 * Lists each graph under every one of its subjects, as the catalog does. Names that differ only by case are the same
 * subject. Graphs without one go under Other, which comes last.
 */
export function groupBySubject(graphs: Graph[]): SubjectGroup[] {
  const groups = new Map<string, SubjectGroup>();
  for (const graph of graphs) {
    for (const name of graph.subjects.length > 0 ? graph.subjects : ['Other']) {
      const key = name.toLowerCase();
      const group = groups.get(key) ?? { name, id: `subject-${key.replaceAll(' ', '-')}`, graphs: [] };
      if (!group.graphs.includes(graph)) group.graphs.push(graph);
      groups.set(key, group);
    }
  }
  const other = groups.get('other');
  return [...groups.values()].sort(
    (a, b) => Number(a === other) - Number(b === other) || compare(a.name, b.name)
  );
}

/** Such as "1 graph" or "5 graphs". */
export function count(n: number, noun: string): string {
  return `${n.toLocaleString('en')} ${noun}${n === 1 ? '' : 's'}`;
}

function compare(a: string, b: string): number {
  return a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
}

function textList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(plainText).filter(Boolean) : [];
}

/** Puts text on one line, without control characters. Anything that isn't text becomes empty. */
function plainText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
}

function parseCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
