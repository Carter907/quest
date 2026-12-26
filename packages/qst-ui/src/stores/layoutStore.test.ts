import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LayoutStore } from './layoutStore';

const WIDE = 1280;
const NARROW = 800;

function openStore(rememberGraphPanes?: boolean) {
  const layout = new LayoutStore({
    storageNamespace: 'test',
    selectedGuideId: '',
    rememberGraphPanes,
    isQuizRunning: () => false,
    onGraphCenterViewChange: () => {}
  });
  layout.initViewportAndPrefs();
  return layout;
}

function panes(layout: LayoutStore) {
  return { left: layout.leftPaneOpen, right: layout.rightPaneOpen };
}

describe('LayoutStore graph panels', () => {
  let saved: Map<string, string>;

  beforeEach(() => {
    saved = new Map();
    vi.stubGlobal('window', {
      innerWidth: WIDE,
      localStorage: {
        getItem: (key: string) => saved.get(key) ?? null,
        setItem: (key: string, value: string) => void saved.set(key, value),
        removeItem: (key: string) => void saved.delete(key)
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens both panels on every load when not remembering', () => {
    openStore().toggleLeftPane();
    expect(panes(openStore())).toEqual({ left: true, right: true });
  });

  it('reopens both panels when the window grows and not remembering', () => {
    const layout = openStore();
    layout.setViewportWidth(NARROW);
    expect(panes(layout)).toEqual({ left: false, right: false });
    layout.setViewportWidth(WIDE);
    expect(panes(layout)).toEqual({ left: true, right: true });
  });

  it('starts closed on a first visit when remembering', () => {
    expect(panes(openStore(true))).toEqual({ left: false, right: false });
  });

  it('restores panels the user opened and closed', () => {
    const first = openStore(true);
    first.toggleLeftPane();
    first.toggleRightPane();
    expect(panes(openStore(true))).toEqual({ left: true, right: true });

    openStore(true).setRightPaneOpen(false);
    expect(panes(openStore(true))).toEqual({ left: true, right: false });
  });

  it('does not remember a panel that was opened automatically', () => {
    const layout = openStore(true);
    layout.rightPaneOpen = true;
    layout.toggleLeftPane();
    expect(panes(openStore(true))).toEqual({ left: true, right: false });
  });

  it('does not remember drawers, and restores saved panels when the window grows', () => {
    const layout = openStore(true);
    layout.toggleLeftPane();
    layout.setViewportWidth(NARROW);
    layout.toggleRightPane();
    expect(panes(layout)).toEqual({ left: false, right: true });
    layout.setViewportWidth(WIDE);
    expect(panes(layout)).toEqual({ left: true, right: false });
  });
});
