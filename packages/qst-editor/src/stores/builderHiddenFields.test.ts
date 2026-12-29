import { describe, expect, it } from 'vitest';
import type { graph, quiz } from '../models';
import { ChangedError, type StudioClient } from '../studioClient';
import { BuilderStore } from './builderStore';

const choices = [
  { id: 'c1', text: 'Yes', correct: true, feedback: 'Right' },
  { id: 'c2', text: 'No', correct: false, feedback: '' }
];

/** The part of a question that its type decides. */
const byType: Record<string, Partial<quiz.QuizItemDTO>> = {
  multiple_choice: { choices },
  true_false: { choices },
  multiple_answers: { choices },
  fill_in_the_blank: { blanks: { b1: { type: 'text', answers: ['one'] } } },
  numerical: { numeric: { value: 4, tolerance: 0.5, tolerance_type: 'absolute' } },
  math_expression: { math: { answer: 'x+1', grading_mode: 'equivalent' } },
  spelling: { spelling: { answer: 'knot', mask: 'k__t', hint: 'Tied in rope' } },
  matching: {
    pairs: [
      { prompt: 'a', target: '1' },
      { prompt: 'b', target: '2' }
    ],
    distractors: ['3']
  },
  ordering: { items: ['first', 'second'], top_label: 'Start', bottom_label: 'End' },
  essay: {}
};

const question = (type: string, changes: Partial<quiz.EditableItem> = {}) =>
  ({
    id: 'q1',
    title: 'Knots',
    guide_id: 'g',
    segment: '1-5',
    scope: 'lesson',
    type,
    points: 3,
    prompt: 'Old [b1]?',
    feedback: 'General feedback',
    solution: 'Worked solution',
    created_at: '2020-01-02T03:04:05Z',
    ...byType[type],
    revision: 'r1',
    ...changes
  }) as quiz.EditableItem;

/** Opens a question in the editor. `disk.item` is the saved version. */
function open(item: quiz.EditableItem, guideScope = 'lesson') {
  const disk = { item };
  let saves = 1;
  const client = {
    getQuizItems: async () => [disk.item],
    saveQuizItem: async (_dir: string, saved: quiz.QuizItemDTO, baseRevision: string) => {
      if (disk.item.revision !== baseRevision) throw new ChangedError('it changed');
      const revision = `r${++saves}`;
      disk.item = { ...saved, revision };
      return revision;
    }
  };
  const builder = new BuilderStore({
    client: client as unknown as StudioClient,
    graphDir: '/graph',
    selectedGuide: { id: 'g', scope: guideScope } as graph.GuideDetailDTO,
    getActiveSegment: () => 'ALL',
    applySegmentRange: () => {},
    setStatusMessage: () => {},
    openBuilderTab: () => {},
    onQuizItemsMutated: async () => {}
  });
  builder.loadBankItemIntoBuilder(item);
  return { builder, disk };
}

describe('saving a question with fields the editor does not show', () => {
  it.each(Object.keys(byType))('changes only the prompt of a %s question', async (type) => {
    const { builder, disk } = open(question(type));
    for (const [prompt, revision] of [['New [b1]?', 'r2'], ['Newer [b1]?', 'r3']]) {
      builder.itemPrompt = prompt;
      await builder.saveItem();
      expect(disk.item).toEqual(question(type, { prompt, revision }));
    }
  });

  it('adds nothing to a question that lacks them', async () => {
    const bare = { points: undefined, feedback: undefined, solution: undefined, scope: '', created_at: undefined };
    const { builder, disk } = open(question('multiple_choice', bare));
    await builder.saveItem();
    expect(disk.item).toEqual(question('multiple_choice', { ...bare, revision: 'r2' }));
  });

  it.each(Object.keys(byType))('saves and clears the solution of a %s question', async (type) => {
    const { builder, disk } = open(question(type));
    builder.itemSolution = ' New solution ';
    expect(builder.isDirty).toBe(true);
    await builder.saveItem();
    expect(disk.item).toEqual(question(type, { solution: 'New solution', revision: 'r2' }));
    builder.itemSolution = ' ';
    await builder.saveItem();
    expect(disk.item).toEqual(question(type, { solution: undefined, revision: 'r3' }));
  });

  it("corrects a scope that differs from the guide's, which would stop every save", async () => {
    const { builder, disk } = open(question('essay'), 'definition');
    await builder.saveItem();
    expect(disk.item).toEqual(question('essay', { scope: 'definition', revision: 'r2' }));
  });

  it('keeps shared fields when the type changes', async () => {
    const { builder, disk } = open(question('multiple_choice'));
    builder.changeItemType('essay');
    await builder.saveItem();
    expect(disk.item).toEqual(question('essay', { revision: 'r2' }));
  });

  it('keeps outside changes to them when the user keeps their own edits', async () => {
    const { builder, disk } = open(question('multiple_choice'));
    builder.itemPrompt = 'Mine?';
    disk.item = question('multiple_choice', { prompt: 'Theirs?', feedback: 'Better', revision: 'other' });
    await builder.saveItem();
    builder.keepLocalItem();
    await builder.saveItem();
    expect(disk.item).toMatchObject({ prompt: 'Mine?', feedback: 'Better' });
  });

  it('does not carry them into the next question', async () => {
    const { builder, disk } = open(question('multiple_choice'));
    builder.resetBuilderForm();
    disk.item = question('essay', { revision: '' });
    builder.changeItemType('essay');
    builder.itemPrompt = 'Fresh?';
    await builder.saveItem();
    expect(disk.item).toMatchObject({ prompt: 'Fresh?', scope: 'lesson' });
    expect(disk.item.created_at).not.toBe('2020-01-02T03:04:05Z');
    for (const field of ['points', 'feedback', 'solution'] as const) expect(disk.item[field]).toBeUndefined();
  });
});
