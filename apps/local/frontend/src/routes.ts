/** Address of a graph's welcome page. */
export function graphPath(name: string): string {
  return `/graphs/${encodeURIComponent(name)}`;
}

/** The graph that an address is in, and the rest of the address after it. Null outside any graph. */
export function parseGraphPath(pathname: string): { name: string; rest: string } | null {
  const [, encoded, rest] = /^\/graphs\/([^/]+)(.*)$/.exec(pathname) ?? [];
  if (!encoded) return null;
  try {
    return { name: decodeURIComponent(encoded), rest };
  } catch {
    return { name: encoded, rest };
  }
}
