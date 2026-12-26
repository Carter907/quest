/** Ignores Markdown marks and punctuation, since file names can't hold every character. */
function normalizeTitle(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]/gu, '');
}

/** Whether the guide's text opens with its own title as a top-level heading. */
export function opensWithTitle(body: string, title: string): boolean {
  const heading = /^\s*?#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/m.exec(body);
  if (!heading || body.slice(0, heading.index).trim() !== '') return false;
  return normalizeTitle(heading[1]) === normalizeTitle(title);
}
