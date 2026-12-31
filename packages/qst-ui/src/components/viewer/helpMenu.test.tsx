import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import HelpMenu from './HelpMenu';

vi.mock('./useMenu', () => ({
  useMenu: () => ({ open: true, setOpen: () => {}, wrapRef: null, buttonRef: null })
}));

describe('help menu', () => {
  it("links to Quest's license and source without giving away the graph's address", () => {
    const page = renderToStaticMarkup(<HelpMenu />);
    const link = page.match(/<a [^>]*href="https:\/\/github\.com\/Carter907\/quest"[^>]*>.*?<\/a>/)?.[0];
    expect(link).toContain('Quest license and source code');
    expect(link).toContain('rel="noopener noreferrer"');
  });
});
