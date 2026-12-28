import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KNOWLEDGE_GRAPH_HELP, VIEWER_HELP } from '@qst/ui/stores/viewer/helpLinks';

describe('help links', () => {
  it.each([VIEWER_HELP, KNOWLEDGE_GRAPH_HELP])('$label leads to a page in docs', ({ url }) => {
    const [, path] = url.split('/blob/main/');
    expect(existsSync(new URL(`../../../${path}`, import.meta.url))).toBe(true);
  });
});
