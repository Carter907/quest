import { describe, expect, it } from 'vitest';
import type { graph, quiz } from '../backend/models';
import { ChangedError, type StudioClient } from '../backend/studioClient';
import { BuilderStore } from './builderStore';

const essay = (id: string, prompt: string) =>
  ({ id, guide_id: 'g', prompt, type: 'essay', segment: 'ALL', revision: prompt }) as quiz.EditableItem;

/** Opens the question editor, backed by questions that tests can change. */
function openOnDisk() {
  const disk = new Map([essay('q1', 'One?'), essay('q2', 'Two?')].map((item) => [item.id, item]));
  const client = {
    getQuizItems: async () => [...disk.values()],
    saveQuizItem: async (_dir: string, item: quiz.QuizItemDTO, baseRevision: string) => {
      if ((disk.get(item.id)?.revision ?? '') !== baseRevision) throw new ChangedError('it changed');
      disk.set(item.id, { ...item, revision: item.prompt });
      return item.prompt;
    }
  };
  const builder = new BuilderStore({
    client: client as unknown as StudioClient,
    graphDir: '/graph',
    selectedGuide: { id: 'g', scope: 'definition' } as graph.GuideDetailDTO,
    getActiveSegment: () => 'ALL',
    applySegmentRange: () => {},
    setStatusMessage: () => {},
    openBuilderTab: () => {},
    onQuizItemsMutated: async () => {}
  });
  const edit = (id: string) => {
    builder.loadBankItemIntoBuilder(disk.get(id)!);
    builder.itemPrompt = 'Mine?';
  };
  return { builder, disk, edit };
}

describe('saving a question that changed on disk', () => {
  it('refuses, then saves over the version the user chose to replace', async () => {
    const { builder, disk, edit } = openOnDisk();
    edit('q1');
    disk.set('q1', essay('q1', 'Theirs?'));
    for (let i = 0; i < 2; i++) {
      await builder.saveItem();
      expect(disk.get('q1')?.prompt).toBe('Theirs?');
      expect(builder.conflict?.current?.prompt).toBe('Theirs?');
      expect(builder.itemPrompt).toBe('Mine?');
    }

    builder.keepLocalItem();
    disk.set('q1', essay('q1', 'Newer?'));
    await builder.saveItem();
    expect(disk.get('q1')?.prompt).toBe('Newer?');

    builder.keepLocalItem();
    await builder.saveItem();
    expect(disk.get('q1')?.prompt).toBe('Mine?');
    expect(builder.conflict).toBeNull();
  });

  it('loads the version on disk', async () => {
    const { builder, disk, edit } = openOnDisk();
    edit('q1');
    disk.set('q1', essay('q1', 'Theirs?'));
    await builder.saveItem();
    builder.reloadItemFromDisk();
    expect(builder.itemPrompt).toBe('Theirs?');

    builder.itemPrompt = 'Both?';
    await builder.saveItem();
    expect(disk.get('q1')?.prompt).toBe('Both?');
  });

  it('adds back a deleted question only if the user keeps the edits', async () => {
    const { builder, disk, edit } = openOnDisk();
    for (const keep of [false, true]) {
      disk.set('q1', essay('q1', 'One?'));
      edit('q1');
      disk.delete('q1');
      await builder.saveItem();
      expect(builder.conflict).toEqual({ current: null });
      expect(disk.has('q1')).toBe(false);

      if (keep) builder.keepLocalItem();
      else builder.reloadItemFromDisk();
      expect(builder.editingItemId).toBe(keep ? 'q1' : null);
      if (keep) await builder.saveItem();
      expect(disk.has('q1')).toBe(keep);
    }
  });

  it('does not mistake its own saves for outside changes', async () => {
    const { builder, disk, edit } = openOnDisk();
    edit('q1');
    await Promise.all([builder.saveItem(), builder.saveItem()]);
    builder.itemPrompt = 'Again?';
    await builder.saveItem();
    expect(builder.conflict).toBeNull();
    expect(disk.get('q1')?.prompt).toBe('Again?');
  });

  it('leaves a question alone if it was opened during a save', async () => {
    const { builder, disk, edit } = openOnDisk();
    edit('q1');
    const save = builder.saveItem();
    edit('q2');
    await save;
    expect(builder.editingItemId).toBe('q2');
    await builder.saveItem();
    expect(disk.get('q1')?.prompt).toBe('Mine?');
    expect(disk.get('q2')?.prompt).toBe('Mine?');
    expect(builder.conflict).toBeNull();
  });
});
