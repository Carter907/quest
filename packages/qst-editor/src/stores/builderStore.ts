import { makeAutoObservable, runInAction } from 'mobx';
import type { graph, quiz } from '../models';
import { ChangedError, errorText, type StudioClient } from '../studioClient';
import { buildQuizItemPayload } from './builderHelpers';
import { getExpectedMathAnswers, type MathSpecLike } from '@qst/ui/stores/mathGrading';
import type { NumericSpecLike } from '@qst/ui/stores/numericGrading';
import {
  type BuilderNotice,
  type EditableBlank,
  type EditableChoice,
  type EditableMathSpec,
  type EditableNumericSpec,
  type EditablePair,
  type EditableSpellingSpec,
  defaultBlank,
  defaultChoices,
  defaultMathSpec,
  defaultNumericSpec,
  defaultSpellingSpec,
  defaultTrueFalseChoices
} from './types';

function numericSpecToEditable(spec?: NumericSpecLike | null): EditableNumericSpec {
  if (!spec) return defaultNumericSpec();
  const isRange = typeof spec.min === 'number' || typeof spec.max === 'number';
  return {
    mode: isRange ? 'range' : 'value',
    value: typeof spec.value === 'number' ? String(spec.value) : '',
    tolerance: typeof spec.tolerance === 'number' ? String(spec.tolerance) : '',
    toleranceType: (spec.tolerance_type || '').toLowerCase() === 'percent' ? 'percent' : 'absolute',
    min: typeof spec.min === 'number' ? String(spec.min) : '',
    max: typeof spec.max === 'number' ? String(spec.max) : '',
    unit: spec.unit || '',
    displayAnswer: spec.display_answer || ''
  };
}

function mathSpecToEditable(spec?: MathSpecLike | null): EditableMathSpec {
  if (!spec) return defaultMathSpec();
  const answers = getExpectedMathAnswers(spec);
  return {
    answers: answers.length > 0 ? answers : [''],
    gradingMode: (spec.grading_mode || '').toLowerCase() === 'exact' ? 'exact' : 'equivalent',
    variables: Array.isArray(spec.variables) ? spec.variables.join(', ') : ''
  };
}

function spellingSpecToEditable(spec?: quiz.SpellingSpecDTO | null): EditableSpellingSpec {
  if (!spec) return defaultSpellingSpec();
  return {
    answer: spec.answer || '',
    acceptedAnswers: Array.isArray(spec.accepted_answers) ? [...spec.accepted_answers] : [],
    mask: spec.mask || '',
    revealRatio: typeof spec.reveal_ratio === 'number' ? String(spec.reveal_ratio) : '',
    caseSensitive: Boolean(spec.case_sensitive)
  };
}

export interface BuilderStoreHost {
  readonly client: StudioClient;
  readonly graphDir: string;
  readonly selectedGuide: graph.GuideDetailDTO | null;
  getActiveSegment(): string;
  applySegmentRange(segmentStr: string): void;
  setStatusMessage(msg: string): void;
  openBuilderTab(): void;
  onQuizItemsMutated(guideId: string): Promise<void>;
}

export class BuilderStore {
  private readonly host: BuilderStoreHost;

  editingItemId: string | null = null;
  /** The version of the question being edited, or an empty string for a new one. */
  editingRevision: string = '';
  /** The question being edited, as last read or saved. A save keeps its fields that the form doesn't show. */
  private original: quiz.QuizItemDTO | null = null;
  /** Set when a save was refused. `current` is the question on disk, or null if it was deleted. */
  conflict: { current: quiz.EditableItem | null } | null = null;
  saving: boolean = false;
  itemTitle: string = '';
  itemPrompt: string = '';
  /** Segment loaded from a question or typed by the author. Null follows the line selection. */
  itemSegment: string | null = null;
  itemType: string = 'multiple_choice';
  builderNotice: BuilderNotice | null = null;

  itemChoices: EditableChoice[] = defaultChoices();
  itemBlanks: EditableBlank[] = [defaultBlank('b1')];
  itemNumeric: EditableNumericSpec = defaultNumericSpec();
  itemMath: EditableMathSpec = defaultMathSpec();
  itemSpelling: EditableSpellingSpec = defaultSpellingSpec();
  itemPairs: EditablePair[] = [
    { prompt: '', target: '' },
    { prompt: '', target: '' }
  ];
  itemDistractors: string[] = [];
  itemOrderItems: string[] = ['', ''];
  itemTopLabel: string = '';
  itemBottomLabel: string = '';
  itemSolution: string = '';

  /** The form's content when it was last empty, opened or saved. */
  private cleanForm: string;

  constructor(host: BuilderStoreHost) {
    this.host = host;
    this.cleanForm = this.formContent;
    makeAutoObservable<BuilderStore, 'host'>(this, { host: false }, { autoBind: true });
  }

  private get formContent(): string {
    return JSON.stringify([
      this.itemTitle,
      this.itemPrompt,
      this.itemSegment,
      this.itemType,
      this.itemChoices,
      this.itemBlanks,
      this.itemNumeric,
      this.itemMath,
      this.itemSpelling,
      this.itemPairs,
      this.itemDistractors,
      this.itemOrderItems,
      this.itemTopLabel,
      this.itemBottomLabel,
      this.itemSolution
    ]);
  }

  /** Whether the form holds a question, or changes to one, that aren't saved. */
  get isDirty(): boolean {
    return this.formContent !== this.cleanForm;
  }

  changeItemType(newType: string) {
    const empty = !this.editingItemId && !this.isDirty;
    this.itemType = newType;
    if (newType === 'true_false' && this.itemChoices.length !== 2) {
      this.itemChoices = defaultTrueFalseChoices();
    } else if (newType === 'multiple_choice' || newType === 'multiple_answers') {
      if (this.itemChoices.length === 0) {
        this.itemChoices = defaultChoices();
      }
    }
    if (empty) this.cleanForm = this.formContent;
  }

  get targetSegment(): string {
    return this.itemSegment ?? this.host.getActiveSegment();
  }

  setItemSegment(segment: string) {
    this.itemSegment = segment;
    this.host.applySegmentRange(segment);
  }

  /** Drops the stored segment so the question targets the current line selection. */
  clearItemSegment() {
    this.itemSegment = null;
  }

  loadBankItemIntoBuilder(item: quiz.EditableItem) {
    this.editingItemId = item.id;
    this.editingRevision = item.revision;
    this.original = item;
    this.conflict = null;
    this.itemTitle = item.title || item.id;
    this.itemPrompt = item.prompt;
    const rawType = item.type || 'multiple_choice';
    this.itemType =
      rawType === 'choice'
        ? 'multiple_choice'
        : rawType === 'numeric'
          ? 'numerical'
          : rawType === 'math' || rawType === 'symbolic'
            ? 'math_expression'
            : rawType === 'vocab'
              ? 'spelling'
              : rawType;

    if (item.choices && item.choices.length > 0) {
      this.itemChoices = item.choices.map((c, idx) => ({
        id: c.id || `c${idx + 1}`,
        text: c.text,
        correct: c.correct,
        feedback: c.feedback || ''
      }));
    } else {
      this.itemChoices = this.itemType === 'true_false' ? defaultTrueFalseChoices() : defaultChoices();
    }

    if (item.blanks && Object.keys(item.blanks).length > 0) {
      this.itemBlanks = Object.entries(item.blanks).map(([token, b]) => {
        const normalizedType =
          b.type === 'numerical'
            ? 'numeric'
            : b.type === 'math_expression' || b.type === 'symbolic'
              ? 'math'
              : ((b.type as 'text' | 'dropdown' | 'numeric' | 'math') || 'text');
        return {
          token,
          type: normalizedType,
          answers: b.answers && b.answers.length > 0 ? [...b.answers] : [''],
          options: b.options && b.options.length > 0 ? [...b.options] : ['', ''],
          correct: b.correct || '',
          numeric: numericSpecToEditable(b),
          math: mathSpecToEditable(b)
        };
      });
    } else {
      this.itemBlanks = [defaultBlank('b1')];
    }

    this.itemNumeric = numericSpecToEditable(item.numeric);
    this.itemMath = mathSpecToEditable(item.math);
    this.itemSpelling = spellingSpecToEditable(item.spelling);

    if (item.pairs && item.pairs.length > 0) {
      this.itemPairs = item.pairs.map((p) => ({ prompt: p.prompt, target: p.target }));
    } else {
      this.itemPairs = [
        { prompt: '', target: '' },
        { prompt: '', target: '' }
      ];
    }
    this.itemDistractors = item.distractors ? [...item.distractors] : [];

    if (item.items && item.items.length > 0) {
      this.itemOrderItems = [...item.items];
    } else {
      this.itemOrderItems = ['', ''];
    }
    this.itemTopLabel = item.top_label || '';
    this.itemBottomLabel = item.bottom_label || '';

    this.itemSolution = item.solution || '';

    this.builderNotice = null;
    this.setItemSegment(item.segment);
    this.cleanForm = this.formContent;
    this.host.openBuilderTab();
    this.host.setStatusMessage(`Editing ${this.itemType} question ${item.id}`);
  }

  resetBuilderForm(silent = false) {
    this.editingItemId = null;
    this.editingRevision = '';
    this.original = null;
    this.conflict = null;
    this.itemTitle = '';
    this.itemPrompt = '';
    this.itemSegment = null;
    this.itemChoices = this.itemType === 'true_false' ? defaultTrueFalseChoices() : defaultChoices();
    this.itemBlanks = [defaultBlank('b1')];
    this.itemNumeric = defaultNumericSpec();
    this.itemMath = defaultMathSpec();
    this.itemSpelling = defaultSpellingSpec();
    this.itemPairs = [
      { prompt: '', target: '' },
      { prompt: '', target: '' }
    ];
    this.itemDistractors = [];
    this.itemOrderItems = ['', ''];
    this.itemTopLabel = '';
    this.itemBottomLabel = '';
    this.itemSolution = '';
    this.builderNotice = null;
    this.cleanForm = this.formContent;
    if (!silent) {
      this.host.setStatusMessage('Cleared builder for new question draft');
    }
  }

  private reindexChoices(choices: EditableChoice[]): EditableChoice[] {
    const hasCorrect = choices.some((c) => c.correct);
    return choices.map((c, idx) => ({
      ...c,
      id: `c${idx + 1}`,
      correct: hasCorrect ? c.correct : idx === 0
    }));
  }

  addChoice() {
    this.itemChoices = this.reindexChoices([
      ...this.itemChoices,
      { id: '', text: '', correct: false, feedback: '' }
    ]);
  }

  removeChoice(index: number) {
    if (this.itemChoices.length > 2) {
      const filtered = this.itemChoices.filter((_, i) => i !== index);
      this.itemChoices = this.reindexChoices(filtered);
    }
  }

  setCorrectChoice(index: number) {
    this.itemChoices = this.itemChoices.map((c, i) => ({
      ...c,
      correct: i === index
    }));
  }

  toggleMultipleAnswerCorrect(index: number) {
    this.itemChoices = this.itemChoices.map((c, i) => ({
      ...c,
      correct: i === index ? !c.correct : c.correct
    }));
  }

  addBlank() {
    const nextNum = this.itemBlanks.length + 1;
    this.itemBlanks = [...this.itemBlanks, defaultBlank(`b${nextNum}`)];
  }

  removeBlank(index: number) {
    if (this.itemBlanks.length > 1) {
      this.itemBlanks = this.itemBlanks.filter((_, i) => i !== index);
    }
  }

  addBlankAnswer(blankIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex) {
        return { ...b, answers: [...b.answers, ''] };
      }
      return b;
    });
  }

  removeBlankAnswer(blankIndex: number, ansIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex && b.answers.length > 1) {
        return { ...b, answers: b.answers.filter((_, j) => j !== ansIndex) };
      }
      return b;
    });
  }

  addBlankOption(blankIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex) {
        return { ...b, options: [...b.options, ''] };
      }
      return b;
    });
  }

  removeBlankOption(blankIndex: number, optIndex: number) {
    this.itemBlanks = this.itemBlanks.map((b, i) => {
      if (i === blankIndex && b.options.length > 1) {
        return { ...b, options: b.options.filter((_, j) => j !== optIndex) };
      }
      return b;
    });
  }

  addMatchingPair() {
    this.itemPairs = [...this.itemPairs, { prompt: '', target: '' }];
  }

  removeMatchingPair(index: number) {
    if (this.itemPairs.length > 2) {
      this.itemPairs = this.itemPairs.filter((_, i) => i !== index);
    }
  }

  addDistractor() {
    this.itemDistractors = [...this.itemDistractors, ''];
  }

  removeDistractor(index: number) {
    this.itemDistractors = this.itemDistractors.filter((_, i) => i !== index);
  }

  addOrderItem() {
    this.itemOrderItems = [...this.itemOrderItems, ''];
  }

  removeOrderItem(index: number) {
    if (this.itemOrderItems.length > 2) {
      this.itemOrderItems = this.itemOrderItems.filter((_, i) => i !== index);
    }
  }

  moveOrderItem(index: number, direction: 'up' | 'down') {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= this.itemOrderItems.length) return;
    const updated = [...this.itemOrderItems];
    const temp = updated[index];
    updated[index] = updated[target];
    updated[target] = temp;
    this.itemOrderItems = updated;
  }

  reorderOrderItems(fromIndex: number, toIndex: number) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.itemOrderItems.length ||
      toIndex >= this.itemOrderItems.length
    ) {
      return;
    }
    const updated = [...this.itemOrderItems];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    this.itemOrderItems = updated;
  }

  async saveItem() {
    const selectedGuide = this.host.selectedGuide;
    // A second click would send the old revision again, and look like an outside change.
    if (!selectedGuide || this.conflict || this.saving) return;

    const built = buildQuizItemPayload(
      selectedGuide,
      this.targetSegment.trim(),
      {
        editingItemId: this.editingItemId,
        itemTitle: this.itemTitle,
        itemPrompt: this.itemPrompt,
        itemType: this.itemType,
        itemChoices: this.itemChoices,
        itemBlanks: this.itemBlanks,
        itemNumeric: this.itemNumeric,
        itemMath: this.itemMath,
        itemSpelling: this.itemSpelling,
        itemPairs: this.itemPairs,
        itemDistractors: this.itemDistractors,
        itemOrderItems: this.itemOrderItems,
        itemTopLabel: this.itemTopLabel,
        itemBottomLabel: this.itemBottomLabel,
        itemSolution: this.itemSolution
      },
      this.original
    );

    if (!built.ok) {
      this.host.setStatusMessage(built.error);
      this.builderNotice = { type: 'error', text: built.error };
      return;
    }

    const newItem = built.item;
    const openedId = this.editingItemId;
    const submitted = this.formContent;
    this.saving = true;
    try {
      const revision = await this.host.client.saveQuizItem(
        this.host.graphDir,
        newItem,
        this.editingRevision
      );
      runInAction(() => {
        // Another question may have been opened during the save.
        if (this.editingItemId !== openedId) return;
        this.editingItemId = newItem.id;
        this.editingRevision = revision;
        this.original = newItem;
        this.cleanForm = submitted;
      });
      await this.host.onQuizItemsMutated(selectedGuide.id);
      const msg = `Saved ${newItem.type} question (${newItem.id}) to items.yaml`;
      this.host.setStatusMessage(msg);
      this.builderNotice = { type: 'success', text: msg };
    } catch (err: any) {
      if (err instanceof ChangedError && (await this.showConflict(newItem.id, selectedGuide.id))) {
        return;
      }
      const msg = `Save failed: ${errorText(err)}`;
      this.host.setStatusMessage(msg);
      this.builderNotice = { type: 'error', text: msg };
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }

  /** Returns a question as it is on disk now, or null if it's gone. */
  private async readItem(itemId: string): Promise<quiz.EditableItem | null> {
    const items = await this.host.client.getQuizItems(this.host.graphDir, '');
    return items.find((item) => item.id === itemId) ?? null;
  }

  /** Finds the newer version of a question, so the user can choose. Returns whether that worked. */
  private async showConflict(itemId: string, guideId: string): Promise<boolean> {
    try {
      const current = await this.readItem(itemId);
      runInAction(() => {
        if (this.editingItemId !== itemId) return;
        this.conflict = { current };
        this.builderNotice = null;
      });
      this.host.setStatusMessage(`"${itemId}" was modified externally on disk`);
      await this.host.onQuizItemsMutated(guideId);
      return true;
    } catch {
      return false;
    }
  }

  /** Drops local edits after an outside change. */
  reloadItemFromDisk() {
    if (!this.conflict) return;
    const { current } = this.conflict;
    if (current) {
      this.loadBankItemIntoBuilder(current);
      this.host.setStatusMessage(`Reloaded "${current.id}" from disk`);
    } else {
      this.resetBuilderForm();
    }
  }

  /** Keeps local edits after an outside change, so the next save replaces that change. */
  keepLocalItem() {
    if (!this.conflict) return;
    this.editingRevision = this.conflict.current?.revision ?? '';
    this.original = this.conflict.current ?? this.original;
    this.conflict = null;
    this.host.setStatusMessage('Keeping local edits');
  }

  /** Deletes a question, unless it's no longer the version the user saw. */
  async deleteBankItem({ id: itemId, revision }: Pick<quiz.EditableItem, 'id' | 'revision'>) {
    const selectedGuide = this.host.selectedGuide;
    if (!selectedGuide || !itemId) return;
    try {
      try {
        await this.host.client.deleteQuizItem(this.host.graphDir, itemId, revision);
      } catch (err) {
        if (!(err instanceof ChangedError)) throw err;
        // If it's already gone, there is nothing left to refuse.
        if (await this.readItem(itemId)) {
          await this.host.onQuizItemsMutated(selectedGuide.id);
          const msg = `${itemId} wasn't deleted, because it changed on disk. Check the new version first.`;
          this.host.setStatusMessage(msg);
          this.builderNotice = { type: 'error', text: msg };
          return;
        }
      }
      if (this.editingItemId === itemId) {
        this.resetBuilderForm(true);
      }
      await this.host.onQuizItemsMutated(selectedGuide.id);
      this.host.setStatusMessage(`Deleted ${itemId} from items.yaml`);
    } catch (err: any) {
      this.host.setStatusMessage(`Delete failed: ${errorText(err)}`);
    }
  }
}
