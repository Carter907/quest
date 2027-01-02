import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { QstProvider, type QstAppState, type QstBackend } from '../../backend';
import type { graph } from '../../models';
import GuideDetails from './GuideDetails';

const GUIDE: graph.GuideDetailDTO = {
  id: 'Chain Rule',
  scope: 'concept',
  folder_path: 'differentiation',
  body: '# Chain Rule\n\n## Statement\n\n## Composition\n\nx',
  line_count: 7,
  prerequisites: ['Derivatives'],
  sub_guides: [{ guide: 'Composition', segment: '## Composition' }],
  tags: ['calculus']
};

interface View {
  guide?: Partial<graph.GuideDetailDTO>;
  learningPath?: string[];
  questions?: number;
  readerLine?: number | null;
  view?: 'reader' | 'map';
}

function render({
  guide,
  learningPath = [],
  questions = 3,
  readerLine = null,
  view = 'reader'
}: View = {}): string {
  const store = {
    graph: {
      guides: [
        { id: 'Differentiation', sub_guides: [{ guide: 'Chain Rule', segment: '## Chain Rule' }] }
      ]
    },
    layout: { theme: 'dark', graphCenterView: view, readerLine },
    practice: { practiceStage: 'overview' },
    quizItems: Array(questions).fill({}),
    learningPath
  };
  return renderToStaticMarkup(
    <QstProvider backend={{} as QstBackend} store={store as unknown as QstAppState}>
      <GuideDetails guide={{ ...GUIDE, ...guide }} />
    </QstProvider>
  );
}

/** What a reader sees, without tags. */
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

describe('guide details', () => {
  it('shows the scope, the guide it is part of, and its tags', () => {
    expect(text(render())).toContain('Concept · Part of Differentiation Chain Rule calculus');
    expect(text(render({ guide: { id: 'Limits' } }))).not.toContain('Part of');
  });

  it('shows section names once and without Markdown syntax', () => {
    const html = render();
    expect(html).not.toContain('##');
    expect(html).toContain('aria-label="Open the full guide: Composition"');
    expect(html.match(/Full guide/g)).toHaveLength(1);
  });

  it('marks the section being read', () => {
    expect(render({ readerLine: 4 }).match(/aria-current="location"/g)).toHaveLength(1);
    expect(render({ readerLine: 1 })).not.toContain('aria-current');
    expect(render()).not.toContain('aria-current');
  });

  it('offers the whole path only when it has more than the prerequisites', () => {
    expect(text(render({ learningPath: ['Limits', 'Derivatives', 'Chain Rule'] }))).toContain(
      'Show all 2 guides it builds on'
    );
    expect(render({ learningPath: ['Derivatives', 'Chain Rule'] })).not.toContain('it builds on');
    expect(render({ guide: { prerequisites: [] } })).not.toContain('Read first');
  });

  it('leads to practice and to the other view', () => {
    expect(render()).toContain('Practice 3 questions');
    expect(render({ questions: 1 })).toContain('Practice 1 question<');
    expect(render({ questions: 0 })).not.toContain('Practice');
    expect(render()).toContain('Open map');
    expect(render({ view: 'map' })).toContain('Open guide');
  });
});
