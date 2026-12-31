// The catalog of graphs at qstweb.org/catalog. Its entries are copied from other websites, so this file checks
// everything it reads, and pages must show the values as plain text.

export interface CatalogEntry {
  address: string;
  title: string;
  description: string;
  subjects: string[];
}

// The same limit as engine/graph/subjects.go in the qst repository.
const MAX_SUBJECTS = 3;

/** Returns the address of a graph's home page, written the same way each time so that it's listed only once. */
export function parseAddress(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error(`"${raw}" isn't a web address. Use the whole address, starting with https://`);
  }
  if (url.protocol !== 'https:') {
    throw new Error(`${raw} must start with https://`);
  }
  if (url.username || url.password) {
    throw new Error('The address has a user name or password in it, and the catalog is public');
  }
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/index\.html$/, '/').replace(/\/*$/, '/');
  return url.href;
}

/** Checks a graph's details, and returns only the ones the catalog keeps. */
export function parseEntry(address: string, details: unknown): CatalogEntry {
  if (!isRecord(details)) throw new Error('its details are missing');
  const title = plainText(details.title);
  if (!title) throw new Error('it has no title');
  return {
    address: parseAddress(address),
    title,
    description: plainText(details.description),
    subjects: parseSubjects(details.subjects)
  };
}

/** Reads catalog.json, which may have been edited by hand. */
export function parseCatalog(json: string): CatalogEntry[] {
  const entries: unknown = JSON.parse(json);
  if (!Array.isArray(entries)) throw new Error('catalog.json must be a list');
  const seen = new Set<string>();
  return entries.map((value: unknown, i) => {
    try {
      if (!isRecord(value) || typeof value.address !== 'string') throw new Error('it has no address');
      const entry = parseEntry(value.address, value);
      if (seen.has(entry.address)) throw new Error(`${entry.address} is already listed`);
      seen.add(entry.address);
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
    throw new Error('it has no subjects. Add some to the graph, then publish it again');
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
