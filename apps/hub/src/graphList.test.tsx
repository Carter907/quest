import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GraphList, { type ListState } from './GraphList';
import { parseLibrary } from './library';

const show = (state: ListState) => renderToStaticMarkup(<GraphList state={state} onRetry={() => {}} />);
const showGraphs = (...graphs: object[]) =>
  show({ status: 'ready', graphs: parseLibrary({ schema_version: 1, graphs }) });

describe('graph list', () => {
  it('says when there are no graphs', () => {
    expect(showGraphs()).toContain('No graphs yet');
  });

  it('offers to try again when the list did not load', () => {
    const page = show({ status: 'failed' });
    expect(page).toContain('didn’t load');
    expect(page).toContain('Try Again');
    expect(page).not.toContain('No graphs yet');
  });

  it('shows one graph without a count or subject links', () => {
    const page = showGraphs({ folder: 'calculus-1', title: 'Calculus I', subjects: ['Mathematics'], guide_count: 1 });
    expect(page).toContain('calculus-1/"');
    expect(page).toContain('1 guide');
    expect(page).not.toContain('question');
    expect(page).not.toContain('1 graph');
    expect(page).not.toContain('<nav');
  });

  it('counts graphs and subjects, without counting Other', () => {
    const page = showGraphs({ folder: 'a', subjects: ['Art'] }, { folder: 'b' });
    expect(page).toContain('2 graphs in 1 subject.');
    expect(page).toContain('href="#subject-other"');
  });

  it('shows every value as plain text', () => {
    const html = '<img src=x onerror=alert(1)>';
    const page = showGraphs({
      folder: 'a',
      title: html,
      description: html,
      subjects: [html],
      authors: [html],
      license: { name: html }
    });
    expect(page).not.toContain('<img');
    expect(page).toContain(`<bdi>&lt;img src=x onerror=alert(1)&gt;</bdi>`);
  });
});
