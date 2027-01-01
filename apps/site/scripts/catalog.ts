// Adds, refreshes and removes graphs in apps/site/catalog.json. Usage is in USAGE below.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { STUDY, findGraph, parseCatalog, parseEntry, parseFolder, type CatalogEntry } from '../src/catalog.ts';
import { groupBySubject } from '../src/catalogHtml.ts';

const CATALOG_FILE = fileURLToPath(new URL('../catalog.json', import.meta.url));
const TIMEOUT_MS = 20_000;

const USAGE = `Usage:
  pnpm catalog add <folder>         List a graph from the archive, or update it if it's already listed
  pnpm catalog refresh [<folder>]   Copy the latest details of one graph, or of all of them
  pnpm catalog remove <folder>      Stop listing a graph

<folder> is the graph's folder in the archive, such as linear-algebra.`;

export interface CatalogOptions {
  file: string;
  fetch: typeof fetch;
  log: (message: string) => void;
}

/** Runs one command. It returns the exit code, and throws when nothing could be done. */
export async function runCatalog(args: string[], options: CatalogOptions): Promise<number> {
  const [command, rawFolder] = args;
  const known = command === 'add' || command === 'refresh' || command === 'remove';
  if (!known || args.length > 2 || (rawFolder === undefined && command !== 'refresh')) {
    throw new Error(USAGE);
  }

  const { file, log } = options;
  const entries = parseCatalog(readFileSync(file, 'utf8'));
  const save = (next: CatalogEntry[]) => writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  const folder = rawFolder === undefined ? undefined : parseFolder(rawFolder);
  const listed = entries.find((entry) => entry.folder === folder);

  if (folder && !listed && command !== 'add') throw new Error(`${folder} isn't in the catalog`);
  if (command === 'remove') {
    save(entries.filter((entry) => entry !== listed));
    log(`Removed ${listed?.title}. It stays in the archive.`);
    return 0;
  }

  const archive = await fetchArchive(options.fetch);
  if (folder && !listed) {
    const entry = readGraph(archive, folder);
    const next = [...entries, entry];
    save(next);
    log(`Added ${describe(entry)}`);
    logNewHeadings(entries, next, log);
    return 0;
  }

  // A graph that can't be listed keeps its old details, so it doesn't stop the rest.
  let failed = 0;
  const next = entries.map((entry) => {
    if (listed && entry !== listed) return entry;
    try {
      const latest = readGraph(archive, entry.folder);
      const changed = JSON.stringify(latest) !== JSON.stringify(entry);
      log(changed ? `Updated ${describe(latest)}` : `No change to ${entry.title}`);
      return latest;
    } catch (err) {
      failed++;
      log(`Kept the old details of ${entry.title}: ${(err as Error).message}`);
      return entry;
    }
  });
  save(next);
  logNewHeadings(entries, next, log);
  return failed > 0 ? 1 : 0;
}

/** Downloads the archive's list of graphs. */
async function fetchArchive(fetchFile: typeof fetch): Promise<unknown> {
  const url = `${STUDY}graphs.json`;
  try {
    const res = await fetchFile(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    // fetch() reports only "fetch failed", and keeps the reason in cause.
    const { message, cause } = err as Error;
    throw new Error(`Can't read ${url}: ${cause instanceof Error ? cause.message : message}`);
  }
}

function readGraph(archive: unknown, folder: string): CatalogEntry {
  const graph = findGraph(archive, folder);
  if (graph === undefined) throw new Error(`${folder} isn't in the archive`);
  try {
    return parseEntry(graph);
  } catch (err) {
    throw new Error(`Can't list ${folder}: ${(err as Error).message}`);
  }
}

/** Points out new subject headings, because "Math" and "Mathematics" would be two headings for the same thing. */
function logNewHeadings(before: CatalogEntry[], after: CatalogEntry[], log: CatalogOptions['log']) {
  const old = new Set(groupBySubject(before).map((group) => group.id));
  const groups = groupBySubject(after);
  const names = (list: typeof groups) => list.map((group) => `  ${group.name}`).join('\n');
  const added = groups.filter((group) => !old.has(group.id));
  const existing = groups.filter((group) => old.has(group.id));
  if (added.length === 0 || existing.length === 0) return;
  log(`
New subject headings:
${names(added)}
Headings already in the catalog:
${names(existing)}
If a new heading means the same as one already there, use the existing name in the graph's settings. Once that change is
in the archive, run "pnpm catalog refresh".`);
}

function describe(entry: CatalogEntry): string {
  return `${entry.title} (${entry.subjects.join(', ')})`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await runCatalog(process.argv.slice(2), { file: CATALOG_FILE, fetch, log: console.log });
  } catch (err) {
    console.error((err as Error).message);
    process.exitCode = 1;
  }
}
