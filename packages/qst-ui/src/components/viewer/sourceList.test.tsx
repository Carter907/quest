import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SourceList from './SourceList';

const render = (sources: Parameters<typeof SourceList>[0]['sources']) =>
  renderToStaticMarkup(<SourceList sources={sources} />);

describe('source list', () => {
  it('is left out when the graph names no sources', () => {
    expect(render([])).toBe('');
  });

  it('shows who made a source and how it was used', () => {
    const page = render([{ title: 'Book', by: 'Ada and Ben', note: 'Sets the order.' }]);
    expect(page).toContain('Based on');
    expect(page).toContain('Ada and Ben');
    expect(page).toContain('Sets the order.');
    expect(page).not.toContain('<a ');
  });

  it('links a source without telling its site where the graph is', () => {
    const page = render([{ title: 'Notes', url: 'https://example.com/notes' }]);
    expect(page).toContain('href="https://example.com/notes"');
    expect(page).toContain('rel="noopener noreferrer"');
  });
});
