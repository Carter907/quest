import { graphAddress, type CatalogEntry } from './catalog.ts';

/** The comment in catalog.html that the list replaces. */
export const CATALOG_MARKER = '<!-- catalog -->';

interface SubjectGroup {
  name: string;
  id: string;
  entries: CatalogEntry[];
}

/** Puts the list of graphs into a page. It runs at build time, so the page needs no script to show it. */
export function insertCatalog(page: string, entries: CatalogEntry[]): string {
  // A function, because replace() gives "$&" and similar text in a string a special meaning.
  return page.replace(CATALOG_MARKER, () => renderCatalog(entries));
}

/** Lists each graph under every one of its subjects. Names that differ only by case are the same subject. */
export function groupBySubject(entries: CatalogEntry[]): SubjectGroup[] {
  const groups = new Map<string, SubjectGroup>();
  for (const entry of [...entries].sort((a, b) => compare(a.title, b.title))) {
    for (const name of entry.subjects) {
      const key = name.toLowerCase();
      const group = groups.get(key) ?? { name, id: `subject-${key.replaceAll(' ', '-')}`, entries: [] };
      group.entries.push(entry);
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((a, b) => compare(a.name, b.name));
}

function renderCatalog(entries: CatalogEntry[]): string {
  if (entries.length === 0) {
    return '<p class="mt-10 border-t border-border pt-8 text-sm text-muted">No graphs are listed yet.</p>';
  }
  const groups = groupBySubject(entries);
  return (groups.length > 1 ? renderSubjectLinks(groups) : '') + groups.map(renderGroup).join('');
}

function renderSubjectLinks(groups: SubjectGroup[]): string {
  const links = groups.map(
    ({ name, id }) =>
      `<li class="min-w-0"><a href="#${escapeHtml(encodeURIComponent(id))}" class="btn btn-secondary h-auto min-h-[30px] max-w-full py-1 whitespace-normal wrap-anywhere">${escapeHtml(name)}</a></li>`
  );
  return `<nav aria-label="Subjects" class="mt-8"><ul class="flex flex-wrap gap-2">${links.join('')}</ul></nav>`;
}

function renderGroup({ name, id, entries }: SubjectGroup): string {
  const safeId = escapeHtml(id);
  return `
    <section aria-labelledby="${safeId}" class="mt-10 grid gap-x-10 gap-y-6 border-t border-border pt-8 md:grid-cols-12">
      <h2 id="${safeId}" dir="auto" class="font-editorial scroll-mt-24 text-xl font-bold tracking-tight text-main wrap-anywhere md:col-span-4">${escapeHtml(name)}</h2>
      <ul class="space-y-7 md:col-span-8">${entries.map(renderEntry).join('')}</ul>
    </section>`;
}

function renderEntry(entry: CatalogEntry): string {
  const { title, description } = entry;
  const text = description
    ? `<p dir="auto" class="mt-1.5 line-clamp-4 text-sm leading-relaxed text-muted wrap-anywhere">${escapeHtml(description)}</p>`
    : '';
  return `
        <li>
          <h3 dir="auto" class="text-base font-semibold text-main wrap-anywhere">
            <a href="${escapeHtml(graphAddress(entry))}" target="_blank" rel="noopener noreferrer" class="underline decoration-border-focus underline-offset-4 transition hover:decoration-current">${escapeHtml(title)}</a>
          </h3>
          ${text}
        </li>`;
}

function compare(a: string, b: string): number {
  return a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}
