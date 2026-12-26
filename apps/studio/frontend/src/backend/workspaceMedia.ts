/** Asset server path for workspace images. Keep in sync with URLPrefix in internal/media/media.go. */
export const WORKSPACE_MEDIA_PREFIX = '/workspace-media/';

/**
 * Maps an image reference to its Studio asset URL, resolving paths as `qst-web` does
 * (apps/web-cli/internal/bundle/media.go): relative to `sourceDir`, or to the workspace root when
 * they start with `/`. External URLs and paths that leave the workspace are returned unchanged.
 */
export function resolveWorkspaceImageUrl(
  src: string,
  sourceDir: string,
  workspaceDir: string
): string {
  const trimmed = src.trim();
  if (
    !workspaceDir ||
    !trimmed ||
    /^(#|\/\/|\/data\/|[a-z][a-z0-9+.-]*:)/i.test(trimmed)
  ) {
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

  // The webview can reuse an image already loaded from the same URL, so keep workspaces distinct.
  const query = `?ws=${encodeURIComponent(workspaceDir)}`;
  return (
    WORKSPACE_MEDIA_PREFIX + segments.map(encodeURIComponent).join('/') + query + (fragment ?? '')
  );
}
