import { describe, expect, it } from 'vitest';
import { graphPath, parseGraphPath } from './routes';

describe('graph addresses', () => {
  it('finds the graph and what follows it', () => {
    expect(parseGraphPath('/graphs/sql-basics')).toEqual({ name: 'sql-basics', rest: '' });
    expect(parseGraphPath('/graphs/My%20graph/guide/A%2FB')).toEqual({
      name: 'My graph',
      rest: '/guide/A%2FB'
    });
    expect(parseGraphPath('/graphs/50%')).toEqual({ name: '50%', rest: '' });
  });

  it('leaves other addresses to the library', () => {
    for (const path of ['/', '/graphs', '/graphs/', '/guide/Loops']) {
      expect(parseGraphPath(path)).toBeNull();
    }
  });

  it('reads back every name', () => {
    for (const name of ['sql-basics', 'My graph', 'C & C++', 'a#b?c', '50%', 'Größe']) {
      expect(parseGraphPath(graphPath(name))).toEqual({ name, rest: '' });
    }
  });
});
