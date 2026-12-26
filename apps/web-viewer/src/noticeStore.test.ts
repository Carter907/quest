import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRIEF_NOTICE_MS, NoticeStore } from './noticeStore';

describe('NoticeStore', () => {
  let store: NoticeStore;
  const texts = () => store.notices.map((n) => n.text);

  beforeEach(() => {
    vi.useFakeTimers();
    store = new NoticeStore();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('removes a confirmation after a few seconds', () => {
    store.info('Copied');
    vi.advanceTimersByTime(BRIEF_NOTICE_MS - 1);
    expect(texts()).toEqual(['Copied']);
    vi.advanceTimersByTime(1);
    expect(texts()).toEqual([]);
  });

  it('gives a repeated confirmation its full time', () => {
    store.info('Copied');
    vi.advanceTimersByTime(BRIEF_NOTICE_MS - 1);
    store.info('Copied');
    vi.advanceTimersByTime(BRIEF_NOTICE_MS - 1);
    expect(texts()).toEqual(['Copied']);
  });

  it('keeps errors and sticky notices until dismissed', () => {
    store.error('Import failed');
    store.info('Link: https://example.com', { sticky: true });
    store.info('Copied');
    vi.advanceTimersByTime(BRIEF_NOTICE_MS * 10);
    expect(texts()).toEqual(['Import failed', 'Link: https://example.com']);

    store.dismiss(store.notices[0].id);
    expect(texts()).toEqual(['Link: https://example.com']);
  });

  it('does not stack the same error twice', () => {
    store.error('Import failed');
    store.error('Import failed');
    expect(texts()).toEqual(['Import failed']);
  });
});
