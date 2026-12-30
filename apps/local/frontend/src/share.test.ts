import { expect, it } from 'vitest';
import { formatSize } from './share';

it('shows sizes the way file managers do', () => {
  const sizes = [0, 999, 1000, 9_940, 9_960, 48_200_000, 999_600, 2_500_000_000, 5e12];
  expect(sizes.map(formatSize)).toEqual([
    '0 B',
    '999 B',
    '1.0 kB',
    '9.9 kB',
    '10 kB',
    '48 MB',
    '1.0 MB',
    '2.5 GB',
    '5000 GB'
  ]);
});
