import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';

import { graphAddress, parseCatalog } from '../src/catalog.ts';
import { runCatalog } from './catalog.ts';

const CALCULUS = { title: 'Calculus', description: 'Limits and rates.', subjects: ['Mathematics'] };

/** A catalog file, and an archive that holds the graphs in `graphs`, by folder. Set `answer` to replace its list. */
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'catalog.json');
  writeFileSync(file, '[]\n');

  const graphs = new Map<string, object>();
  const archive: { answer?: () => Response } = {};
  const output: string[] = [];
  const fakeFetch = async (url: string | URL | Request) => {
    assert.equal(String(url), 'https://study.qstweb.org/graphs.json');
    if (archive.answer) return archive.answer();
    const list = [...graphs].map(([folder, details]) => ({ folder, ...details }));
    return Response.json({ schema_version: 1, graphs: list });
  };
  const run = (...args: string[]) => runCatalog(args, { file, fetch: fakeFetch, log: (line) => output.push(line) });
  return {
    file,
    graphs,
    archive,
    output,
    run,
    printed: async (...args: string[]) => {
      output.length = 0;
      await run(...args);
      return output.join('\n');
    },
    entries: () => JSON.parse(readFileSync(file, 'utf8')),
    titles: () => JSON.parse(readFileSync(file, 'utf8')).map((e: { title: string }) => e.title)
  };
}

test('add copies only the details the catalog shows', async (t) => {
  const { graphs, run, entries } = setup(t);
  graphs.set('algebra', { ...CALCULUS, title: 'Algebra' });
  graphs.set('calculus-1', {
    ...CALCULUS,
    title: ' Calculus\n<b>I</b>\u0007 ',
    authors: ['Quest'],
    guide_count: 32
  });
  assert.equal(await run('add', 'calculus-1'), 0);
  assert.deepEqual(entries(), [
    {
      folder: 'calculus-1',
      title: 'Calculus <b>I</b>',
      description: 'Limits and rates.',
      subjects: ['Mathematics']
    }
  ]);
  assert.equal(graphAddress(entries()[0]), 'https://study.qstweb.org/calculus-1/');
});

test('adding a graph again updates it', async (t) => {
  const { graphs, run, titles } = setup(t);
  graphs.set('calculus-1', CALCULUS);
  await run('add', 'calculus-1');
  graphs.set('calculus-1', { ...CALCULUS, title: 'Calculus I' });
  await run('add', 'calculus-1');
  assert.deepEqual(titles(), ['Calculus I']);
});

test('add refuses a graph it cannot list', async (t) => {
  const { graphs, run, entries } = setup(t);
  await assert.rejects(run('add', 'calculus-1'), /calculus-1 isn't in the archive/);
  const cases: [object, RegExp][] = [
    [{ ...CALCULUS, title: 7 }, /no title/],
    [{ ...CALCULUS, subjects: undefined }, /no subjects/],
    [{ ...CALCULUS, subjects: [] }, /no subjects/],
    [{ ...CALCULUS, subjects: 'Law' }, /must be a list/],
    [{ ...CALCULUS, subjects: ['Law', { name: 'Arts' }] }, /blank/],
    [{ ...CALCULUS, subjects: ['A', 'B', 'C', 'D'] }, /4 subjects/],
    [{ ...CALCULUS, subjects: ['Law', 'law'] }, /same subject twice/]
  ];
  for (const [details, message] of cases) {
    graphs.set('calculus-1', details);
    await assert.rejects(run('add', 'calculus-1'), message);
  }
  assert.deepEqual(entries(), []);
});

test('only folder names that can be addresses are accepted', async (t) => {
  const { graphs, run } = setup(t);
  const bad = ['', '..', '../evil', '_viewer', 'a/b', 'Calculus', 'a--b', 'a\n', 'https://example.com/calculus/'];
  for (const folder of bad) {
    graphs.set(folder, CALCULUS);
    await assert.rejects(run('add', folder), /isn't the name of a graph's folder/, folder);
  }
});

test('nothing changes when the list cannot be read', async (t) => {
  const { graphs, archive, run, titles } = setup(t);
  graphs.set('calculus-1', CALCULUS);
  await run('add', 'calculus-1');
  const cases: [() => Response, RegExp][] = [
    [() => new Response('Not found', { status: 404 }), /Can't read https:\/\/study\.qstweb\.org\/graphs\.json: HTTP 404/],
    [() => new Response('<!doctype html>'), /Can't read/],
    [() => Response.json(null), /isn't a list of graphs/],
    [() => Response.json({ schema_version: 2, graphs: [] }), /isn't a list of graphs/],
    [() => Response.json({ schema_version: 1, graphs: {} }), /isn't a list of graphs/],
    [
      () => {
        throw new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') });
      },
      /ENOTFOUND/
    ]
  ];
  for (const [answer, message] of cases) {
    archive.answer = answer;
    await assert.rejects(run('add', 'algebra'), message);
    assert.deepEqual(titles(), ['Calculus']);
  }
});

test('refresh keeps the old details of a graph that left the archive', async (t) => {
  const { graphs, run, printed, titles, output } = setup(t);
  graphs.set('calculus-1', CALCULUS);
  graphs.set('algebra', { ...CALCULUS, title: 'Algebra' });
  await run('add', 'calculus-1');
  await run('add', 'algebra');
  assert.equal(await printed('refresh'), 'No change to Calculus\nNo change to Algebra');

  graphs.delete('calculus-1');
  graphs.set('algebra', { ...CALCULUS, title: 'Algebra II' });
  assert.equal(await run('refresh'), 1);
  assert.deepEqual(titles(), ['Calculus', 'Algebra II']);
  assert.match(output.join('\n'), /Kept the old details of Calculus: calculus-1 isn't in the archive/);

  graphs.set('algebra', { ...CALCULUS, title: 'Algebra III' });
  graphs.set('calculus-1', { ...CALCULUS, title: 'Calculus I' });
  assert.equal(await run('refresh', 'calculus-1'), 0);
  assert.deepEqual(titles(), ['Calculus I', 'Algebra II']);
});

test('a new subject heading is pointed out', async (t) => {
  const { graphs, printed } = setup(t);
  graphs.set('calculus-1', CALCULUS);
  assert.doesNotMatch(await printed('add', 'calculus-1'), /New subject/, 'the first graph has nothing to match');

  graphs.set('algebra', { ...CALCULUS, title: 'Algebra', subjects: ['Math', 'mathematics'] });
  const added = await printed('add', 'algebra');
  assert.match(added, /New subject headings:\n  Math\nHeadings already in the catalog:\n  mathematics\n/);
  assert.doesNotMatch(await printed('refresh'), /New subject/, 'nothing changed');

  graphs.set('algebra', { ...CALCULUS, title: 'Algebra' });
  assert.doesNotMatch(await printed('refresh'), /New subject/, 'a heading went away');
  graphs.set('algebra', { ...CALCULUS, title: 'Algebra', subjects: ['Maths'] });
  assert.match(await printed('refresh', 'algebra'), /New subject headings:\n  Maths\n.*:\n  Mathematics\n/);
});

test('remove works without the archive', async (t) => {
  const { graphs, archive, run, entries } = setup(t);
  graphs.set('calculus-1', CALCULUS);
  await run('add', 'calculus-1');
  archive.answer = () => new Response('Not found', { status: 404 });
  assert.equal(await run('remove', 'calculus-1'), 0);
  assert.deepEqual(entries(), []);
  await assert.rejects(run('remove', 'calculus-1'), /isn't in the catalog/);
});

test('a command that makes no sense shows the usage', async (t) => {
  const { run } = setup(t);
  for (const args of [[], ['list'], ['add'], ['remove'], ['add', 'algebra', 'algebra']]) {
    await assert.rejects(run(...args), /Usage:/);
  }
});

test('a broken catalog file is never saved over', async (t) => {
  const { file, graphs, run } = setup(t);
  graphs.set('algebra', CALCULUS);
  const entry = { folder: 'calculus-1', ...CALCULUS };
  for (const [broken, message] of [
    ['{}', /must be a list/],
    ['[', /JSON/],
    [JSON.stringify([entry, entry]), /entry 2: .* already listed/],
    [JSON.stringify([{ ...entry, folder: '//evil.com' }]), /entry 1: /],
    [JSON.stringify([{ ...CALCULUS, address: 'https://example.com/' }]), /entry 1: /]
  ] as [string, RegExp][]) {
    writeFileSync(file, broken);
    await assert.rejects(run('add', 'algebra'), message);
    assert.equal(readFileSync(file, 'utf8'), broken);
  }
});

test('the catalog in this repository can be read', () => {
  parseCatalog(readFileSync(new URL('../catalog.json', import.meta.url), 'utf8'));
});
