import { describe, expect, it } from 'vitest';
import type { graph, quiz } from '../models';
import { ChangedError, type StudioClient } from '../studioClient';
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
    },
    deleteQuizItem: async (_dir: string, itemId: string, baseRevision: string) => {
      if (disk.get(itemId)?.revision !== baseRevision) throw new ChangedError('it changed');
      disk.delete(itemId);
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

describe('deleting a question that changed on disk', () => {
  it('refuses until the user has seen the new version', async () => {
    const { builder, disk, edit } = openOnDisk();
    const seen = disk.get('q1')!;
    edit('q1');
    disk.set('q1', essay('q1', 'Theirs?'));
    await builder.deleteBankItem(seen);
    expect(disk.get('q1')?.prompt).toBe('Theirs?');
    expect(builder.builderNotice?.text).toContain('changed on disk');
    expect(builder.itemPrompt).toBe('Mine?');

    await builder.deleteBankItem(disk.get('q1')!);
    expect([...disk.keys()]).toEqual(['q2']);
    expect(builder.editingItemId).toBeNull();
  });

  it('accepts that a question is already gone', async () => {
    const { builder, disk, edit } = openOnDisk();
    const seen = disk.get('q1')!;
    edit('q1');
    await Promise.all([builder.deleteBankItem(seen), builder.deleteBankItem(seen)]);
    expect(disk.has('q1')).toBe(false);
    expect(builder.editingItemId).toBeNull();
    expect(builder.builderNotice?.type).not.toBe('error');
  });
});

describe('noticing an unsaved question', () => {
  it('follows edits, saves and resets', async () => {
    const { builder, disk, edit } = openOnDisk();
    expect(builder.isDirty).toBe(false);
    builder.changeItemType('true_false');
    expect(builder.isDirty).toBe(false);
    builder.itemPrompt = 'New?';
    expect(builder.isDirty).toBe(true);
    builder.resetBuilderForm();
    expect(builder.isDirty).toBe(false);

    builder.loadBankItemIntoBuilder(disk.get('q1')!);
    expect(builder.isDirty).toBe(false);
    edit('q1');
    expect(builder.isDirty).toBe(true);
    await builder.saveItem();
    expect(builder.isDirty).toBe(false);
  });

  it('keeps edits made during a save', async () => {
    const { builder, edit } = openOnDisk();
    edit('q1');
    const save = builder.saveItem();
    builder.itemPrompt = 'More?';
    await save;
    expect(builder.isDirty).toBe(true);
  });

  it('keeps edits after a refused save', async () => {
    const { builder, disk, edit } = openOnDisk();
    edit('q1');
    disk.set('q1', essay('q1', 'Theirs?'));
    await builder.saveItem();
    expect(builder.isDirty).toBe(true);
    builder.keepLocalItem();
    expect(builder.isDirty).toBe(true);
  });
});
