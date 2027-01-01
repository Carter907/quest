import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { CatalogEntry } from '../src/catalog.ts';
import { CATALOG_MARKER, groupBySubject, insertCatalog } from '../src/catalogHtml.ts';

function graph(title: string, subjects: string[], more: Partial<CatalogEntry> = {}): CatalogEntry {
  return { folder: 'one', title, description: '', subjects, ...more };
}

const render = (entries: CatalogEntry[]) => insertCatalog(`<main>${CATALOG_MARKER}</main>`, entries);

test('a graph is listed under each of its subjects, in order', () => {
  const groups = groupBySubject([
    graph('Unit 10', ['Mathematics']),
    graph('Unit 9', ['mathematics', 'Data and AI']),
    graph('Verbs', ['Languages'])
  ]);
  assert.deepEqual(
    groups.map((g) => [g.name, g.entries.map((e) => e.title)]),
    [
      ['Data and AI', ['Unit 9']],
      ['Languages', ['Verbs']],
      ['mathematics', ['Unit 9', 'Unit 10']]
    ]
  );
});

test('text from authors is never read as HTML', () => {
  const attack = `"'><script>alert(1)</script>&amp;$&`;
  const html = render([graph(attack, [attack, 'Law'], { description: attack, folder: attack })]);
  assert.doesNotMatch(html, /<script/);
  const safe = '&quot;&#39;&gt;&lt;script&gt;alert(1)&lt;/script&gt;&amp;amp;$&amp;';
  for (const tag of ['h2', 'a', 'p']) assert.ok(html.includes(`>${safe}</${tag}>`), tag);
  // Every quote that's left belongs to an attribute the page wrote itself.
  assert.doesNotMatch(html.replace(/ [a-z-]+="[^"<>]*"/g, ''), /"/);
});

test('subject links lead to their groups', () => {
  const html = render([graph('One', ['Data and AI', 'C#', '数学'])]);
  const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
  const links = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => decodeURIComponent(m[1]));
  assert.equal(ids.length, 3);
  assert.deepEqual(links, ids);
  assert.doesNotMatch(render([graph('One', ['Law'])]), /<nav/);
});

test('a graph links to its address in the archive', () => {
  assert.match(render([graph('One', ['Law'], { folder: 'calculus-1' })]), /href="https:\/\/study\.qstweb\.org\/calculus-1\/"/);
});

test('an empty catalog says so', () => {
  assert.match(render([]), /No graphs are listed yet/);
});

test('the catalog page has a place for the list', () => {
  const page = readFileSync(new URL('../catalog.html', import.meta.url), 'utf8');
  assert.equal(page.split(CATALOG_MARKER).length, 2);
});
