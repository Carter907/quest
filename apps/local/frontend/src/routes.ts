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
