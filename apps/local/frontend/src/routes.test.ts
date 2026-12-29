import { describe, expect, it } from 'vitest';
import {
  graphPath,
  notePath,
  parseGraphPath,
  parseLibraryPath,
  sectionPath,
  studioPath
} from './routes';

describe('graph addresses', () => {
  it('finds the graph and what follows it', () => {
    expect(parseGraphPath('/graphs/sql-basics')).toEqual({
      studio: false,
      name: 'sql-basics',
      rest: ''
    });
    expect(parseGraphPath('/graphs/My%20graph/guide/A%2FB')).toEqual({
      studio: false,
      name: 'My graph',
      rest: '/guide/A%2FB'
    });
    expect(parseGraphPath('/graphs/50%')).toEqual({ studio: false, name: '50%', rest: '' });
  });

  it('leaves other addresses to the library', () => {
    for (const path of ['/', '/graphs', '/graphs/', '/studio', '/studio/', '/guide/Loops']) {
      expect(parseGraphPath(path)).toBeNull();
    }
  });

  it('reads back every name', () => {
    for (const name of ['sql-basics', 'My graph', 'C & C++', 'a#b?c', '50%', 'Größe', 'Maps/PostGIS']) {
      expect(parseGraphPath(graphPath(name))).toEqual({ studio: false, name, rest: '' });
      expect(parseGraphPath(studioPath(name))).toEqual({ studio: true, name, rest: '' });
    }
  });
});

describe('library addresses', () => {
  const parse = (path: string) => {
    const { pathname, search } = new URL(path, 'http://localhost');
    return parseLibraryPath(pathname, search);
  };

  it('finds the tab', () => {
    for (const section of ['graphs', 'styles', 'learners'] as const) {
      expect(parse(sectionPath(section))).toBe(section);
    }
    expect(parse('/learners/')).toBe('learners');
    expect(parse('/elsewhere')).toBe('graphs');
  });

  it('reads back every note', () => {
    for (const kind of ['styles', 'learners'] as const) {
      expect(parse(notePath(kind))).toEqual({ kind, name: null });
      for (const name of ['Sam', 'new', 'C & C++', 'a#b', '50%', 'Größe', 'Maps/PostGIS']) {
        expect(parse(notePath(kind, name))).toEqual({ kind, name });
      }
    }
  });
});
