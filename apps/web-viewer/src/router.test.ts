import { describe, expect, it } from 'vitest';
import { buildRouteUrl, parseRoute } from './router';

describe('router', () => {
  it('parses root path as default graph mode', () => {
    expect(parseRoute('/', '')).toEqual({
      mode: 'graph',
      guideId: undefined,
      startLine: undefined,
      endLine: undefined
    });
  });

  it('parses guide routes with single line and line ranges', () => {
    expect(parseRoute('/guide/Big_O_Analysis', '?lines=12')).toEqual({
      mode: 'graph',
      guideId: 'Big_O_Analysis',
      startLine: 12,
      endLine: 12
    });

    expect(parseRoute('/guide/Merge%20Sort/', '?lines=5-18')).toEqual({
      mode: 'graph',
      guideId: 'Merge Sort',
      startLine: 5,
      endLine: 18
    });
  });

  it('clamps reversed or invalid line ranges safely', () => {
    expect(parseRoute('/guide/Intro', '?lines=10-4')).toEqual({
      mode: 'graph',
      guideId: 'Intro',
      startLine: 10,
      endLine: 10
    });

    expect(parseRoute('/guide/Intro', '?lines=0-5')).toEqual({
      mode: 'graph',
      guideId: 'Intro',
      startLine: undefined,
      endLine: undefined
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
      buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis', startLine: 4, endLine: 4 })
    ).toBe('/guide/Big_O_Analysis?lines=4');
    expect(
      buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis', startLine: 4, endLine: 9 })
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
      startLine: undefined,
      endLine: undefined,
      view: 'map'
    });

    expect(parseRoute('/guide/Big_O_Analysis', '?lines=5-10&view=map')).toEqual({
      mode: 'graph',
      guideId: 'Big_O_Analysis',
      startLine: 5,
      endLine: 10,
      view: 'map'
    });

    expect(parseRoute('/guide/Big_O_Analysis', '?view=reader')).toEqual({
      mode: 'graph',
      guideId: 'Big_O_Analysis',
      startLine: undefined,
      endLine: undefined
    });

    expect(buildRouteUrl({ mode: 'graph', view: 'map' })).toBe('/?view=map');
    expect(buildRouteUrl({ mode: 'graph', guideId: 'Big_O_Analysis', view: 'map' })).toBe(
      '/guide/Big_O_Analysis?view=map'
    );
    expect(
      buildRouteUrl({
        mode: 'graph',
        guideId: 'Big_O_Analysis',
        startLine: 4,
        endLine: 9,
        view: 'map'
      })
    ).toBe('/guide/Big_O_Analysis?lines=4-9&view=map');
  });
});
