import { describe, expect, it } from 'vitest';
import { addBasePath, buildRouteUrl, parseRoute, stripBasePath } from './router';

describe('router', () => {
  it('opens the welcome page at the root path', () => {
    expect(parseRoute('/', '')).toEqual({ mode: 'welcome' });
    expect(parseRoute('', '')).toEqual({ mode: 'welcome' });
    expect(parseRoute('/', '?ref=newsletter')).toEqual({ mode: 'welcome' });
    expect(buildRouteUrl({ mode: 'welcome' })).toBe('/');
  });

  it('parses guide routes with single line and line ranges', () => {
    expect(parseRoute('/guide/Big_O_Analysis', '?lines=12')).toEqual({
      mode: 'graph',
      guideId: 'Big_O_Analysis',
      lines: [{ start: 12, end: 12 }]
    });

    expect(parseRoute('/guide/Merge%20Sort/', '?lines=5-18')).toEqual({
      mode: 'graph',
      guideId: 'Merge Sort',
      lines: [{ start: 5, end: 18 }]
    });
  });

  it('clamps reversed or invalid line ranges safely', () => {
    expect(parseRoute('/guide/Intro', '?lines=10-4')).toEqual({
      mode: 'graph',
      guideId: 'Intro',
      lines: [{ start: 10, end: 10 }]
    });

    expect(parseRoute('/guide/Intro', '?lines=0-5')).toEqual({
      mode: 'graph',
      guideId: 'Intro'
    });
  });

  it('round-trips links to several ranges', () => {
    const lines = [
      { start: 4, end: 8 },
      { start: 12, end: 12 }
    ];
    const url = buildRouteUrl({ mode: 'graph', guideId: 'Intro', lines });
    expect(url).toBe('/guide/Intro?lines=4-8,12');
    expect(parseRoute('/guide/Intro', '?lines=4-8,12')).toEqual({
      mode: 'graph',
      guideId: 'Intro',
      lines
    });
    expect(parseRoute('/guide/Intro', '?lines=4-8%2C12')).toEqual({
      mode: 'graph',
      guideId: 'Intro',
      lines
    });
  });

  it('parses standalone quiz routes', () => {
    expect(parseRoute('/quizzes', '')).toEqual({ mode: 'quizzes' });
    expect(parseRoute('/quizzes/midterm%2Freview', '')).toEqual({
      mode: 'quizzes',
      quizId: 'midterm/review'
    });
  });

  it('parses and builds curriculum routes with optional unit query param', () => {
    expect(parseRoute('/curriculums', '')).toEqual({ mode: 'curriculums' });
    expect(parseRoute('/curriculums/systems%2Fintro', '')).toEqual({
      mode: 'curriculums',
      curriculumId: 'systems/intro'
    });
    expect(parseRoute('/curriculums/systems%2Fintro', '?unit=u2')).toEqual({
      mode: 'curriculums',
      curriculumId: 'systems/intro',
      unitId: 'u2'
    });
    expect(buildRouteUrl({ mode: 'curriculums' })).toBe('/curriculums');
    expect(buildRouteUrl({ mode: 'curriculums', curriculumId: 'systems/intro' })).toBe(
      '/curriculums/systems%2Fintro'
    );
    expect(
      buildRouteUrl({ mode: 'curriculums', curriculumId: 'systems/intro', unitId: 'u2' })
    ).toBe('/curriculums/systems%2Fintro?unit=u2');
  });

  it('round-trips routes through buildRouteUrl', () => {
    expect(buildRouteUrl({ mode: 'graph' })).toBe('/');
    expect(buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis' })).toBe(
      '/guide/Big_O_Analysis'
    );
    expect(
      buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis', lines: [{ start: 4, end: 4 }] })
    ).toBe('/guide/Big_O_Analysis?lines=4');
    expect(
      buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis', lines: [{ start: 4, end: 9 }] })
    ).toBe('/guide/Big_O_Analysis?lines=4-9');
    expect(buildRouteUrl({ mode: 'quizzes' })).toBe('/quizzes');
    expect(buildRouteUrl({ mode: 'quizzes', quizId: 'week-1/drill' })).toBe(
      '/quizzes/week-1%2Fdrill'
    );
  });

  it('parses and builds Metro Map view query parameter', () => {
    expect(parseRoute('/', '?view=map')).toEqual({
      mode: 'graph',
      guideId: undefined,
      view: 'map'
    });

    expect(parseRoute('/guide/Big_O_Analysis', '?lines=5-10&view=map')).toEqual({
      mode: 'graph',
      guideId: 'Big_O_Analysis',
      lines: [{ start: 5, end: 10 }],
      view: 'map'
    });

    expect(parseRoute('/guide/Big_O_Analysis', '?view=reader')).toEqual({
      mode: 'graph',
      guideId: 'Big_O_Analysis'
    });

    expect(buildRouteUrl({ mode: 'graph', view: 'map' })).toBe('/?view=map');
    expect(buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis', view: 'map' })).toBe(
      '/guide/Big_O_Analysis?view=map'
    );
    expect(
      buildRouteUrl({
        mode: 'graph',
        guideId: 'Big_O_Analysis',
        lines: [{ start: 4, end: 9 }],
        view: 'map'
      })
    ).toBe('/guide/Big_O_Analysis?lines=4-9&view=map');
  });

  it('works under a base path', () => {
    const base = '/graphs/My%20graph';
    for (const [url, full] of [
      ['/', base],
      ['/?view=map', `${base}?view=map`],
      ['/guide/Loops?lines=4', `${base}/guide/Loops?lines=4`],
      ['/quizzes', `${base}/quizzes`]
    ]) {
      expect(addBasePath(url, base)).toBe(full);
      expect(addBasePath(url, '')).toBe(url);
    }
    expect(addBasePath('/', '/my-graph/#')).toBe('/my-graph/');
    expect(addBasePath('/?view=map', '/my-graph/#')).toBe('/my-graph/#?view=map');
    expect(addBasePath('/guide/Loops?lines=4', '/my-graph/#')).toBe('/my-graph/#/guide/Loops?lines=4');
    expect(stripBasePath(base, base)).toBe('/');
    expect(stripBasePath(`${base}/`, base)).toBe('/');
    expect(stripBasePath(`${base}/guide/Loops`, base)).toBe('/guide/Loops');
    expect(stripBasePath('/guide/Loops', '')).toBe('/guide/Loops');
  });
});
