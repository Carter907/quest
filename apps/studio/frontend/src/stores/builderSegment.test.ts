import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { graph, quiz } from '../../wailsjs/go/models';
import { SaveQuizItem } from '../../wailsjs/go/main/App.js';
import { BuilderStore } from './builderStore';

vi.mock('../../wailsjs/go/main/App.js', () => ({
  SaveQuizItem: vi.fn(async () => {}),
  DeleteQuizItem: vi.fn(async () => {})
}));

function makeBuilder() {
  const applySegmentRange = vi.fn();
  const builder = new BuilderStore({
    graphDir: '/graph',
    selectedGuide: { id: 'g', scope: 'definition' } as graph.GuideDetailDTO,
    getActiveSegment: () => '2-3',
    applySegmentRange,
    setStatusMessage: () => {},
    openBuilderTab: () => {},
    onQuizItemsMutated: async () => {}
  });
  return { builder, applySegmentRange };
}

const essay = (segment: string) =>
  ({ id: 'q', guide_id: 'g', prompt: 'Why?', type: 'essay', segment }) as quiz.QuizItemDTO;

async function savedSegment(builder: BuilderStore) {
  await builder.saveItem();
  return vi.mocked(SaveQuizItem).mock.lastCall?.[1].segment;
}

describe('BuilderStore target segment', () => {
  beforeEach(() => vi.mocked(SaveQuizItem).mockClear());

  it.each(['## Limits, @tip', '4-8, 12', 'ALL', '## Not in this guide'])(
    'saves an opened question without changing its segment %s',
    async (segment) => {
      const { builder, applySegmentRange } = makeBuilder();
      builder.loadBankItemIntoBuilder(essay(segment));
      expect(applySegmentRange).toHaveBeenCalledWith(segment);
      expect(await savedSegment(builder)).toBe(segment);
    }
  );

  it('uses the line selection once the author picks lines', async () => {
    const { builder } = makeBuilder();
    builder.loadBankItemIntoBuilder(essay('## Limits'));
    builder.clearItemSegment();
    expect(await savedSegment(builder)).toBe('2-3');
  });

  it('saves a typed segment and forgets it for the next question', async () => {
    const { builder } = makeBuilder();
    builder.itemType = 'essay';
    builder.itemPrompt = 'Why?';
    builder.setItemSegment(' @tip ');
    expect(await savedSegment(builder)).toBe('@tip');
    builder.resetBuilderForm(true);
    expect(builder.targetSegment).toBe('2-3');
  });
});
