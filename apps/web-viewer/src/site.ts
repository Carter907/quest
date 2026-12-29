/** Whether this is the build for exported websites, which can sit in any folder of any static host. */
export const isExport = import.meta.env.MODE === 'export';

/** Returns the address of the folder that holds a page, such as `/my-graph/`. */
export function folderOf(pathname: string): string {
  // Two slashes at the start would name another website.
  return pathname.replace(/[^/]*$/, '').replace(/^\/*/, '/');
}
