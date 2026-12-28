import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { graph, quiz } from '../backend/models';
import type { StudioClient } from '../backend/studioClient';
import { BuilderStore } from './builderStore';

const saveQuizItem = vi.fn<StudioClient['saveQuizItem']>(async () => 'saved');

function makeBuilder() {
  const applySegmentRange = vi.fn();
  const builder = new BuilderStore({
    client: { saveQuizItem } as unknown as StudioClient,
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
  ({ id: 'q', guide_id: 'g', prompt: 'Why?', type: 'essay', segment, revision: 'r1' }) as quiz.EditableItem;

async function savedSegment(builder: BuilderStore) {
  await builder.saveItem();
  return saveQuizItem.mock.lastCall?.[1].segment;
}

describe('BuilderStore target segment', () => {
  beforeEach(() => saveQuizItem.mockClear());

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
