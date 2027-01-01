// The catalog of graphs at qstweb.org/catalog: the ones that the maintainer picked from the public archive. Its details
// come from the archive's list, which many authors write, so this file checks everything it reads, and pages must show
// the values as plain text.

/** The website that holds the archive's graphs and graphs.json. */
export const STUDY = 'https://study.qstweb.org/';

/** The schema_version in packages/bundle/library.go. New fields don't change it. */
const SCHEMA_VERSION = 1;

/** The same rule as IsGraphAddress in packages/bundle/library.go. */
const FOLDER = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// The same limit as engine/graph/subjects.go in the qst repository.
const MAX_SUBJECTS = 3;

export interface CatalogEntry {
  /** The graph's folder in the archive, which is also its address. */
  folder: string;
  title: string;
  description: string;
  subjects: string[];
}

/** The graph's own website. */
export function graphAddress({ folder }: CatalogEntry): string {
  return `${STUDY}${folder}/`;
}

/** Finds a graph in the content of graphs.json. Returns undefined if the archive doesn't have it. */
export function findGraph(list: unknown, folder: string): unknown {
  if (!isRecord(list) || list.schema_version !== SCHEMA_VERSION || !Array.isArray(list.graphs)) {
    throw new Error("graphs.json isn't a list of graphs that this version can read");
  }
  return list.graphs.find((graph: unknown) => isRecord(graph) && graph.folder === folder);
}

/** Checks a graph's details, and returns only the ones the catalog keeps. */
export function parseEntry(details: unknown): CatalogEntry {
  if (!isRecord(details)) throw new Error('its details are missing');
  const title = plainText(details.title);
  if (!title) throw new Error('it has no title');
  return {
    folder: parseFolder(details.folder),
    title,
    description: plainText(details.description),
    subjects: parseSubjects(details.subjects)
  };
}

/** Checks the name of a graph's folder in the archive. */
export function parseFolder(value: unknown): string {
  if (typeof value !== 'string' || !FOLDER.test(value)) {
    throw new Error(`${JSON.stringify(value)} isn't the name of a graph's folder, such as linear-algebra`);
  }
  return value;
}

/** Reads catalog.json, which may have been edited by hand. */
export function parseCatalog(json: string): CatalogEntry[] {
  const entries: unknown = JSON.parse(json);
  if (!Array.isArray(entries)) throw new Error('catalog.json must be a list');
  const seen = new Set<string>();
  return entries.map((value: unknown, i) => {
    try {
      const entry = parseEntry(value);
      if (seen.has(entry.folder)) throw new Error(`${entry.folder} is already listed`);
      seen.add(entry.folder);
      return entry;
    } catch (err) {
      throw new Error(`catalog.json, entry ${i + 1}: ${(err as Error).message}`);
    }
  });
}

function parseSubjects(value: unknown): string[] {
  if (value === undefined || value === null) value = [];
  if (!Array.isArray(value)) throw new Error('its subjects must be a list');
  const subjects = value.map(plainText);
  if (subjects.length === 0) {
    throw new Error('it has no subjects. Add some to the graph in the archive first');
  }
  if (subjects.includes('')) throw new Error('one of its subjects is blank');
  if (subjects.length > MAX_SUBJECTS) {
    throw new Error(`it has ${subjects.length} subjects, but a graph can have up to ${MAX_SUBJECTS}`);
  }
  if (new Set(subjects.map((s) => s.toLowerCase())).size < subjects.length) {
    throw new Error('it has the same subject twice');
  }
  return subjects;
}

/** Puts text on one line, without control characters. Anything that isn't text becomes empty. */
function plainText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
