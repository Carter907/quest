// Adds, refreshes and removes graphs in apps/site/catalog.json. Usage is in USAGE below.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { parseAddress, parseCatalog, parseEntry, type CatalogEntry } from '../src/catalog.ts';
import { groupBySubject } from '../src/catalogHtml.ts';

const CATALOG_FILE = fileURLToPath(new URL('../catalog.json', import.meta.url));
const TIMEOUT_MS = 20_000;

const USAGE = `Usage:
  pnpm catalog add <address>         List a graph, or update it if it's already listed
  pnpm catalog refresh [<address>]   Copy the latest details of one graph, or of all of them
  pnpm catalog remove <address>      Stop listing a graph`;

const ADDED_NOTE = `
Anyone will be able to find and open this graph once you push or deploy this change.
Removing it later won't hide it again, because people may have kept its address.`;

const REMOVED_NOTE = `
Its address still works, and stays in the site's Git history if you pushed it. To hide a graph that you published,
run "qst-web delete <graph folder>", then "qst-web publish <graph folder> --new" to give it a new address.`;

export interface CatalogOptions {
  file: string;
  fetch: typeof fetch;
  log: (message: string) => void;
}

/** Runs one command. It returns the exit code, and throws when nothing could be done. */
export async function runCatalog(args: string[], options: CatalogOptions): Promise<number> {
  const [command, rawAddress] = args;
  const known = command === 'add' || command === 'refresh' || command === 'remove';
  if (!known || args.length > 2 || (rawAddress === undefined && command !== 'refresh')) {
    throw new Error(USAGE);
  }

  const { file, log } = options;
  const entries = parseCatalog(readFileSync(file, 'utf8'));
  const save = (next: CatalogEntry[]) => writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  const address = rawAddress === undefined ? undefined : parseAddress(rawAddress);
  const listed = entries.find((entry) => entry.address === address);

  if (command === 'add' && address && !listed) {
    const { entry, release } = await fetchGraph(address, options.fetch);
    const next = [...entries, entry];
    save(next);
    log(`Added ${describe(entry)}${release}`);
    logNewHeadings(entries, next, log);
    log(ADDED_NOTE);
    return 0;
  }
  if (address && !listed) throw new Error(`${address} isn't in the catalog`);
  if (command === 'remove') {
    save(entries.filter((entry) => entry !== listed));
    log(`Removed ${listed?.title}`);
    log(REMOVED_NOTE);
    return 0;
  }

  // A graph that can't be read keeps its old details, so one broken website doesn't stop the rest.
  let failed = 0;
  const next = await Promise.all(
    entries.map(async (entry) => {
      if (listed && entry !== listed) return entry;
      try {
        const { entry: latest, release } = await fetchGraph(entry.address, options.fetch);
        const changed = JSON.stringify(latest) !== JSON.stringify(entry);
        log((changed ? `Updated ${describe(latest)}` : `No change to ${entry.title}`) + release);
        return latest;
      } catch (err) {
        failed++;
        log(`Kept the old details of ${entry.title}: ${(err as Error).message}`);
        return entry;
      }
    })
  );
  save(next);
  logNewHeadings(entries, next, log);
  return failed > 0 ? 1 : 0;
}

/** Reads a graph's details, and a line with its release hash to compare with the one that qst-web printed. */
async function fetchGraph(
  address: string,
  fetchFile: typeof fetch
): Promise<{ entry: CatalogEntry; release: string }> {
  const url = new URL('data/manifest.json', address);
  let manifest: { graph?: unknown; release_hash?: unknown } | null;
  try {
    const res = await fetchFile(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const target = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && target) {
      const moved = new URL(target, url).href.replace(/data\/manifest\.json$/, '');
      throw new Error(`it redirects to ${moved}. Use that address if it's the same graph`);
    }
    if (!res.ok) throw new Error(`there's no graph there (${res.status}). Use the address of its home page`);
    const body = await res.text();
    try {
      manifest = JSON.parse(body);
    } catch {
      throw new Error("there's no graph there. Use the address of its home page");
    }
  } catch (err) {
    // fetch() reports only "fetch failed", and keeps the reason in cause.
    const { message, cause } = err as Error;
    throw new Error(`Can't read ${address}: ${cause instanceof Error ? cause.message : message}`);
  }
  try {
    const entry = parseEntry(address, manifest?.graph);
    const hash = manifest?.release_hash;
    const isHash = typeof hash === 'string' && /^[0-9a-f]{16}$/.test(hash);
    return { entry, release: isHash ? `\n  Release hash: ${hash}` : '' };
  } catch (err) {
    throw new Error(`Can't list ${address}: ${(err as Error).message}`);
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
If a new heading means the same as one already there, use the existing name in the graph's settings. Then publish the
graph again, wait about a minute, and run "pnpm catalog refresh".`);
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
