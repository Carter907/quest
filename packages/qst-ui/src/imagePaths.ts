/**
 * Turns an image reference into the URL that `toUrl` gives for its path in the graph, resolving it as `qst-web` does
 * (apps/web-cli/internal/bundle/media.go): relative to `sourceDir`, or to the graph's folder when it starts with `/`.
 * External URLs and paths that leave the graph are returned unchanged. `toUrl` gets an encoded path without a leading `/`.
 */
export function resolveImagePath(
  src: string,
  sourceDir: string,
  toUrl: (path: string) => string
): string {
  const trimmed = src.trim();
  if (!trimmed || /^(#|\/\/|\/data\/|[a-z][a-z0-9+.-]*:)/i.test(trimmed)) {
    return src;
  }

  const [, rawPath, fragment] = /^([^?#]*)(?:\?[^#]*)?(#.*)?$/s.exec(trimmed) ?? [];
  if (!rawPath) return src;

  let path = rawPath;
  try {
    path = decodeURIComponent(rawPath);
  } catch {
    // Not percent-encoded, so use the path as written
  }

  const segments: string[] = [];
  for (const part of (path.startsWith('/') ? path : `${sourceDir}/${path}`).split('/')) {
    if (part === '' || part === '.') continue;
    if (part !== '..') {
      segments.push(part);
    } else if (segments.pop() === undefined) {
      return src;
    }
  }
  return toUrl(encodePath(segments.join('/'))) + (fragment ?? '');
}

/** Encodes each part of a path, keeping the slashes between them. */
export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}
