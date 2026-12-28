import { resolveImagePath } from '@qst/ui/imagePaths';

/** Asset server path for workspace images. Keep in sync with URLPrefix in internal/media/media.go. */
export const WORKSPACE_MEDIA_PREFIX = '/workspace-media/';

/** Maps an image reference to its Studio asset URL. */
export function resolveWorkspaceImageUrl(
  src: string,
  sourceDir: string,
  workspaceDir: string
): string {
  if (!workspaceDir) return src;
  // The webview can reuse an image already loaded from the same URL, so keep workspaces distinct.
  const query = `?ws=${encodeURIComponent(workspaceDir)}`;
  return resolveImagePath(src, sourceDir, (path) => WORKSPACE_MEDIA_PREFIX + path + query);
}
