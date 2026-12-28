import { createContext, useCallback, useContext } from 'react';
import { useQstBackend } from '../../backend';
import { rewriteImageSources } from '../../markdown';

const ImageSourceDirContext = createContext('');

/** Sets the workspace-relative folder that images in nested Markdown resolve against ('' is the root). */
export const ImageSourceDir = ImageSourceDirContext.Provider;

// Quiz and curriculum `folder_path` values are relative to their own top-level directories.
export function quizImageDir(folderPath?: string): string {
  return folderPath ? `quizzes/${folderPath}` : 'quizzes';
}

export function curriculumImageDir(folderPath?: string): string {
  return folderPath ? `curriculums/${folderPath}` : 'curriculums';
}

/**
 * Returns a function that makes image URLs in rendered HTML loadable by the current backend. Use it only in a component
 * wrapped in `observer`, so that edited images load again.
 */
export function useImageRewriter(imageDir?: string): (html: string) => string {
  const backend = useQstBackend();
  const inheritedDir = useContext(ImageSourceDirContext);
  const dir = imageDir ?? inheritedDir;
  const { imageVersion } = backend;

  return useCallback(
    (html: string) =>
      backend.resolveImageUrl
        ? rewriteImageSources(html, (src) => backend.resolveImageUrl!(src, dir))
        : html,
    [backend, dir, imageVersion]
  );
}
