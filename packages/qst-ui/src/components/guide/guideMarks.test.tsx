import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QstProvider, type QstAppState, type QstBackend } from '../../backend';
import { parseMarkdownBlocksWithLines } from '../../markdown';
import { GuideBlocksList } from './GuideViewer';

/** Renders a guide with its first block highlighted, and the given number of notes on its second. */
function render({ notes, focused = true }: { notes?: number; focused?: boolean }): string {
  const store = {
    selectedGuide: { folder_path: '' },
    layout: { theme: 'dark' },
    doesBlockOverlapSelection: (blk: { startLine: number }) => blk.startLine === 1,
    getActiveSegment: () => '1',
    notes:
      notes === undefined
        ? undefined
        : { notesOn: (start: number) => (start === 3 ? Array(notes).fill({}) : []) }
  };
  return renderToStaticMarkup(
    <QstProvider backend={{} as QstBackend} store={store as unknown as QstAppState}>
      <GuideBlocksList
        blocks={parseMarkdownBlocksWithLines('one\n\ntwo')}
        hasActiveSegment
        focused={focused}
      />
    </QstProvider>
  );
}

describe('notes in a guide', () => {
  it('marks the passages that have notes', () => {
    expect(render({ notes: 1 }).match(/Show the note on this passage/g)).toHaveLength(2); // label and title
    expect(render({ notes: 2 })).toContain('Show 2 notes on this passage');
    expect(render({ notes: 0 })).not.toContain('on this passage');
  });

  it('offers to add one beside the highlight', () => {
    expect(render({ notes: 0 })).toContain('Add note');
  });

  it('shows neither in an app without notes, or in the editor', () => {
    for (const html of [render({}), render({ notes: 1, focused: false })]) {
      expect(html).not.toContain('Add note');
      expect(html).not.toContain('on this passage');
    }
  });
});
