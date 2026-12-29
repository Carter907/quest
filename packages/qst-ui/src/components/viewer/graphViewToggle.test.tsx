import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QstProvider, type QstAppState, type QstBackend } from '../../backend';
import type { GraphCenterView, WorkspaceMode } from '../../stores/types';
import GraphViewToggle from './GraphViewToggle';

interface View {
  view?: GraphCenterView;
  welcomeOpen?: boolean;
  workspaceMode?: WorkspaceMode;
}

function render({ view = 'reader', welcomeOpen = false, workspaceMode = 'graph' }: View): string {
  const store = { graph: {}, layout: { graphCenterView: view }, welcomeOpen, workspaceMode };
  return renderToStaticMarkup(
    <QstProvider backend={{} as QstBackend} store={store as unknown as QstAppState}>
      <GraphViewToggle />
    </QstProvider>
  );
}

describe('graph view toggle', () => {
  it('names the view it leads to', () => {
    expect(render({ view: 'reader' })).toContain('aria-label="Switch to map"');
    expect(render({ view: 'map' })).toContain('aria-label="Switch to reader"');
  });

  it('leads from the welcome page to the map, whatever was open before', () => {
    expect(render({ view: 'reader', welcomeOpen: true })).toContain('aria-label="Switch to map"');
    expect(render({ view: 'map', welcomeOpen: true })).toContain('aria-label="Switch to map"');
  });

  it('is only in the graph workspace', () => {
    expect(render({ workspaceMode: 'quizzes' })).toBe('');
    expect(render({ workspaceMode: 'curriculums' })).toBe('');
  });
});
