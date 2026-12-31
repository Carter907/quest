import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';

import { parseAddress, parseCatalog } from '../src/catalog.ts';
import { runCatalog } from './catalog.ts';

const CALCULUS = { title: 'Calculus', description: 'Limits and rates.', subjects: ['Mathematics'] };
const ADDRESS = 'https://one.example.com/';

/** A catalog file and the websites it can reach. Set a website to a graph, or to a whole response. */
function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, 'catalog.json');
  writeFileSync(file, '[]\n');

  const sites = new Map<string, unknown>();
  const output: string[] = [];
  const fakeFetch = async (url: string | URL | Request) => {
    const site = sites.get(String(url).replace(/data\/manifest\.json$/, ''));
    if (site instanceof Error) throw site;
    if (site instanceof Response) return site;
    return site ? Response.json({ schema_version: 3, graph: site }) : new Response('Not found', { status: 404 });
  };
  return {
    file,
    sites,
    output,
    run: (...args: string[]) => runCatalog(args, { file, fetch: fakeFetch, log: (line) => output.push(line) }),
    entries: () => JSON.parse(readFileSync(file, 'utf8'))
  };
}

test('an address is written one way', () => {
  for (const raw of [
    'https://One.example.com',
    ' https://one.example.com/ ',
    'https://one.example.com/index.html',
    'https://one.example.com/?from=mail#/guide/Loops',
    'https://one.example.com:443//'
  ]) {
    assert.equal(parseAddress(raw), ADDRESS, raw);
  }
  assert.equal(parseAddress('https://example.com/maps/one'), 'https://example.com/maps/one/');
  for (const raw of ['one.example.com', 'http://one.example.com', 'javascript:alert(1)', 'https://me:pw@example.com']) {
    assert.throws(() => parseAddress(raw), Error, raw);
  }
});

test('add copies only the details the catalog shows', async (t) => {
  const { sites, run, entries, output } = setup(t);
  sites.set('https://example.com/maps/one/', {
    ...CALCULUS,
    title: ' Calculus\n<b>I</b>\u0007 ',
    authors: ['Someone'],
    guides: [{ id: 'Slope' }]
  });
  assert.equal(await run('add', 'https://example.com/maps/one'), 0);
  assert.deepEqual(entries(), [
    {
      address: 'https://example.com/maps/one/',
      title: 'Calculus <b>I</b>',
      description: 'Limits and rates.',
      subjects: ['Mathematics']
    }
  ]);
  assert.match(output.join('\n'), /Removing it later won't hide it again/);
});

test('adding a graph again updates it', async (t) => {
  const { sites, run, entries } = setup(t);
  sites.set(ADDRESS, CALCULUS);
  await run('add', ADDRESS);
  sites.set(ADDRESS, { ...CALCULUS, title: 'Calculus I' });
  await run('add', `${ADDRESS}index.html`);
  assert.deepEqual(entries().map((e: { title: string }) => e.title), ['Calculus I']);
});

test('add refuses a graph it cannot list', async (t) => {
  const { sites, run, entries } = setup(t);
  const cases: [unknown, RegExp][] = [
    [undefined, /no graph there \(404\)/],
    [new Response('<!doctype html>'), /no graph there/],
    [new Response('null'), /details are missing/],
    [new Response(null, { status: 301, headers: { location: 'https://two.example.com/data/manifest.json' } }),
      /redirects to https:\/\/two\.example\.com\/\. /],
    [new TypeError('fetch failed', { cause: new Error('getaddrinfo ENOTFOUND') }), /ENOTFOUND/],
    [{ ...CALCULUS, title: 7 }, /no title/],
    [{ ...CALCULUS, subjects: undefined }, /no subjects/],
    [{ ...CALCULUS, subjects: [] }, /no subjects/],
    [{ ...CALCULUS, subjects: 'Law' }, /must be a list/],
    [{ ...CALCULUS, subjects: ['Law', { name: 'Arts' }] }, /blank/],
    [{ ...CALCULUS, subjects: ['A', 'B', 'C', 'D'] }, /4 subjects/],
    [{ ...CALCULUS, subjects: ['Law', 'law'] }, /same subject twice/]
  ];
  for (const [site, message] of cases) {
    sites.set(ADDRESS, site);
    await assert.rejects(run('add', ADDRESS), message);
  }
  assert.deepEqual(entries(), []);
});

test('refresh keeps the old details of a graph it cannot read', async (t) => {
  const { sites, run, entries, output } = setup(t);
  const two = 'https://two.example.com/';
  sites.set(ADDRESS, CALCULUS);
  sites.set(two, { ...CALCULUS, title: 'Algebra' });
  await run('add', ADDRESS);
  await run('add', two);

  sites.delete(ADDRESS);
  sites.set(two, { ...CALCULUS, title: 'Algebra II' });
  assert.equal(await run('refresh'), 1);
  assert.deepEqual(entries().map((e: { title: string }) => e.title), ['Calculus', 'Algebra II']);
  assert.match(output.join('\n'), /Kept the old details of Calculus/);

  sites.set(two, { ...CALCULUS, title: 'Algebra III' });
  sites.set(ADDRESS, { ...CALCULUS, title: 'Calculus I' });
  assert.equal(await run('refresh', ADDRESS), 0);
  assert.deepEqual(entries().map((e: { title: string }) => e.title), ['Calculus I', 'Algebra II']);
});

test('the release hash is printed but not saved', async (t) => {
  const { sites, run, output, entries } = setup(t);
  const publish = (release_hash: unknown, title = 'Calculus') =>
    sites.set(ADDRESS, Response.json({ release_hash, graph: { ...CALCULUS, title } }));
  const printed = async (...args: string[]) => {
    output.length = 0;
    await run(...args);
    return output.join('\n');
  };
  publish('1111111111111111');
  assert.match(await printed('add', ADDRESS), /^Added Calculus \(Mathematics\)\n  Release hash: 1111111111111111\n/);
  publish('1111111111111111');
  assert.equal(await printed('refresh'), 'No change to Calculus\n  Release hash: 1111111111111111');
  publish('2222222222222222', 'Calculus I');
  assert.equal(await printed('refresh'), 'Updated Calculus I (Mathematics)\n  Release hash: 2222222222222222');
  assert.deepEqual(entries(), [{ address: ADDRESS, ...CALCULUS, title: 'Calculus I' }]);

  for (const bad of [undefined, 7, '\u001b[2J', '2222222222222222\n']) {
    publish(bad, 'Calculus I');
    assert.equal(await printed('refresh'), 'No change to Calculus I', JSON.stringify(bad));
  }
});

test('a new subject heading is pointed out', async (t) => {
  const { sites, run, output } = setup(t);
  const two = 'https://two.example.com/';
  const printed = async (...args: string[]) => {
    output.length = 0;
    await run(...args);
    return output.join('\n');
  };
  sites.set(ADDRESS, CALCULUS);
  assert.doesNotMatch(await printed('add', ADDRESS), /New subject/, 'the first graph has nothing to match');

  sites.set(two, { ...CALCULUS, title: 'Algebra', subjects: ['Math', 'mathematics'] });
  const added = await printed('add', two);
  assert.match(added, /New subject headings:\n  Math\nHeadings already in the catalog:\n  mathematics\n/);
  assert.match(added, /Removing it later/);
  assert.doesNotMatch(await printed('refresh'), /New subject/, 'nothing changed');

  sites.set(two, { ...CALCULUS, title: 'Algebra' });
  assert.doesNotMatch(await printed('refresh'), /New subject/, 'a heading went away');
  sites.set(two, { ...CALCULUS, title: 'Algebra', subjects: ['Maths'] });
  assert.match(await printed('refresh', two), /New subject headings:\n  Maths\n.*:\n  Mathematics\n/);
});

test('remove needs no website and says the address still works', async (t) => {
  const { sites, run, entries, output } = setup(t);
  sites.set(ADDRESS, CALCULUS);
  await run('add', ADDRESS);
  sites.clear();
  assert.equal(await run('remove', 'https://one.example.com'), 0);
  assert.deepEqual(entries(), []);
  assert.match(output.join('\n'), /Its address still works/);
  await assert.rejects(run('remove', ADDRESS), /isn't in the catalog/);
});

test('a command that makes no sense shows the usage', async (t) => {
  const { run } = setup(t);
  for (const args of [[], ['list'], ['add'], ['remove'], ['add', ADDRESS, ADDRESS]]) {
    await assert.rejects(run(...args), /Usage:/);
  }
});

test('a broken catalog file is never saved over', async (t) => {
  const { file, sites, run } = setup(t);
  sites.set(ADDRESS, CALCULUS);
  const entry = { address: ADDRESS, ...CALCULUS };
  for (const [broken, message] of [
    ['{}', /must be a list/],
    ['[', /JSON/],
    [JSON.stringify([entry, entry]), /entry 2: .* already listed/],
    [JSON.stringify([{ ...entry, address: 'javascript:alert(1)' }]), /entry 1: /]
  ] as [string, RegExp][]) {
    writeFileSync(file, broken);
    await assert.rejects(run('add', 'https://two.example.com/'), message);
    assert.equal(readFileSync(file, 'utf8'), broken);
  }
});

test('the catalog in this repository can be read', () => {
  parseCatalog(readFileSync(new URL('../catalog.json', import.meta.url), 'utf8'));
});
