import { describe, expect, it } from 'vitest';
import { resolveWorkspaceImageUrl } from './workspaceMedia';

const resolve = (src: string, dir = 'limits') => resolveWorkspaceImageUrl(src, dir, '/ws');

describe('resolveWorkspaceImageUrl', () => {
  it('resolves relative paths against the source folder', () => {
    expect(resolve('images/hole.svg')).toBe('/workspace-media/limits/images/hole.svg?ws=%2Fws');
    expect(resolve('./a.png', '')).toBe('/workspace-media/a.png?ws=%2Fws');
    expect(resolve('../shared/a.png', 'quizzes/unit-1')).toBe(
      '/workspace-media/quizzes/shared/a.png?ws=%2Fws'
    );
  });

  it('resolves a leading slash against the workspace root', () => {
    expect(resolve('/images/a.png')).toBe('/workspace-media/images/a.png?ws=%2Fws');
  });

  it('normalizes encoding, drops the query and keeps the fragment', () => {
    expect(resolve('my%20fig.svg?v=2#view', 'Unit 1')).toBe(
      '/workspace-media/Unit%201/my%20fig.svg?ws=%2Fws#view'
    );
    expect(resolve('50%.png', '')).toBe('/workspace-media/50%25.png?ws=%2Fws');
  });

  it('leaves external and special URLs unchanged', () => {
    for (const src of [
      'https://example.com/a.png',
      'data:image/png;base64,AA==',
      '//cdn.example.com/a.png',
      '/data/media/a.png',
      '#frag',
      ''
    ]) {
      expect(resolve(src)).toBe(src);
    }
  });

  it('does not resolve paths that leave the workspace', () => {
    for (const src of ['../../secret.png', '/../secret.png', '%2e%2e/%2e%2e/secret.png']) {
      expect(resolve(src)).toBe(src);
    }
  });

  it('does nothing without an open workspace', () => {
    expect(resolveWorkspaceImageUrl('a.png', '', '')).toBe('a.png');
  });
});
