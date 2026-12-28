import { describe, expect, it } from 'vitest';
import { getParentDirectory } from './types';

describe('getParentDirectory', () => {
  it('drops the last folder', () => {
    expect(getParentDirectory('/home/me/graphs/sql/')).toBe('/home/me/graphs');
    expect(getParentDirectory('C:\\Graphs\\sql')).toBe('C:\\Graphs');
  });

  it('returns nothing without a parent to suggest', () => {
    for (const path of ['', '/', '/graphs', 'graphs']) expect(getParentDirectory(path)).toBe('');
  });
});
