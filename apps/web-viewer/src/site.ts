/** Returns the address of the folder that holds a page, such as `/my-graph/`. */
export function folderOf(pathname: string): string {
  // Two slashes at the start would name another website.
  return pathname.replace(/[^/]*$/, '').replace(/^\/*/, '/');
}

/**
 * Returns the address of MathLive's fonts, given that of the viewer's own script. They sit beside the script, which
 * graphs that share a viewer load from outside their own folders.
 */
export function fontsBeside(scriptUrl: string): string {
  return new URL('mathlive/fonts', scriptUrl).href;
}
