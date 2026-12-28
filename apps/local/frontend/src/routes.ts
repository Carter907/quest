/** Address of a graph's welcome page. */
export function graphPath(name: string): string {
  return `/graphs/${encodeURIComponent(name)}`;
}

/** Address where a graph is edited. */
export function studioPath(name: string): string {
  return `/studio/${encodeURIComponent(name)}`;
}

export interface GraphRoute {
  studio: boolean;
  name: string;
  /** What follows the name in the address. */
  rest: string;
}

/** The graph that an address is for. Null for any other address. */
export function parseGraphPath(pathname: string): GraphRoute | null {
  const [, mode, encoded, rest] = /^\/(graphs|studio)\/([^/]+)(.*)$/.exec(pathname) ?? [];
  if (!encoded) return null;
  const studio = mode === 'studio';
  try {
    return { studio, name: decodeURIComponent(encoded), rest };
  } catch {
    return { studio, name: encoded, rest };
  }
}

/** Notes are Markdown files with a description: a library's teaching styles, or the user's learners. */
export type NoteKind = 'styles' | 'learners';

/** A tab of the library page. */
export type Section = 'graphs' | NoteKind;

export function sectionPath(section: Section): string {
  return section === 'graphs' ? '/' : `/${section}`;
}

/** Address where a note is edited, or a new one is written if the name is left out. */
export function notePath(kind: NoteKind, name?: string): string {
  return name === undefined ? `/${kind}?new` : `/${kind}/${encodeURIComponent(name)}`;
}

export interface NoteRoute {
  kind: NoteKind;
  /** Null for a new note. */
  name: string | null;
}

/** What an address outside a graph shows: a note, or a tab of the library page. */
export function parseLibraryPath(pathname: string, search: string): NoteRoute | Section {
  const [, kind, encoded] = /^\/(styles|learners)(?:\/([^/]*))?\/?$/.exec(pathname) ?? [];
  if (!kind) return 'graphs';
  if (!encoded) {
    const isNew = new URLSearchParams(search).has('new');
    return isNew ? { kind: kind as NoteKind, name: null } : (kind as NoteKind);
  }
  try {
    return { kind: kind as NoteKind, name: decodeURIComponent(encoded) };
  } catch {
    return { kind: kind as NoteKind, name: encoded };
  }
}
