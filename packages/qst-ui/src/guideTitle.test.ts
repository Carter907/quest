import { describe, expect, it } from 'vitest';
import { opensWithTitle } from './guideTitle';

describe('opensWithTitle', () => {
  it('accepts a matching first heading, after blank lines too', () => {
    expect(opensWithTitle('# Limits\n\nText', 'Limits')).toBe(true);
    expect(opensWithTitle('\n\n# Limits\r\nText', 'Limits')).toBe(true);
    expect(opensWithTitle('# Limits ##\n', 'Limits')).toBe(true);
  });

  it('ignores formatting and characters a file name cannot hold', () => {
    expect(opensWithTitle('# Printing with `printf`', 'Printing with printf')).toBe(true);
    expect(opensWithTitle('# TCP/IP: The Basics', 'TCP-IP The Basics')).toBe(true);
  });

  it('keeps symbols that change the meaning', () => {
    expect(opensWithTitle('# C++', 'C')).toBe(false);
    expect(opensWithTitle('# C#', 'C')).toBe(false);
  });

  it('rejects a different, lower-level, later or missing heading', () => {
    expect(opensWithTitle('# Limits of Functions', 'Limits')).toBe(false);
    expect(opensWithTitle('## Limits', 'Limits')).toBe(false);
    expect(opensWithTitle('Intro\n\n# Limits', 'Limits')).toBe(false);
    expect(opensWithTitle('', 'Limits')).toBe(false);
  });
});
