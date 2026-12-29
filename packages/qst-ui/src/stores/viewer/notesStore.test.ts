import { configure } from 'mobx';
import { describe, expect, it } from 'vitest';
import type { journal } from '../../models';
import { NoteOutdatedError, type NoteInput, type NotesBackend } from './notesBackend';
import { NotesStore } from './notesStore';

configure({ enforceActions: 'never' });

/** Copies like a request or browser storage would. */
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Keeps notes in memory, where a test can change them behind the store's back. */
class MemoryNotes implements NotesBackend {
  saved: Record<string, journal.NoteDTO> = {};
  problem = '';
  private clock = 0;

  add(guide_id: string, text: string, passages?: journal.PassageDTO[]): journal.NoteDTO {
    const now = String(++this.clock).padStart(3, '0');
    const note = { id: `n${now}`, guide_id, text, passages, created_at: now, updated_at: now };
    this.saved[note.id] = note;
    return note;
  }

  async loadNotes() {
    return copy(this.saved);
  }

  async saveNote({ id, guide_id, text, passages, updated_at }: NoteInput) {
    if (this.problem) throw new Error(this.problem);
    if (!id) return copy(this.add(guide_id, text, passages));
    if (this.saved[id]?.updated_at !== updated_at) throw new NoteOutdatedError();
    return copy(this.change(id, { guide_id, text, passages }));
  }

  async deleteNote(id: string, updatedAt: string) {
    if (this.saved[id]?.updated_at !== updatedAt) throw new NoteOutdatedError();
    delete this.saved[id];
  }

  change(id: string, change: Partial<journal.NoteDTO>): journal.NoteDTO {
    const updated_at = String(++this.clock).padStart(3, '0');
    return (this.saved[id] = { ...this.saved[id], ...change, updated_at });
  }
}

async function open() {
  const backend = new MemoryNotes();
  const host = {
    selectedGuideId: 'B',
    guideLines: ['first', '', 'second', '', 'third'] as string[] | null,
    selectedRanges: [] as { start: number; end: number }[],
    guideIds: ['B', 'A'],
    errors: [] as string[],
    showTab() {},
    reportError(message: string) {
      this.errors.push(message);
    }
  };
  const at = (line: number, quote: string) => [{ start: line, end: line, quote }];
  backend.add('B', 'about the third', at(5, 'third'));
  backend.add('B', 'about the first', at(1, 'first'));
  backend.add('B', 'summary');
  backend.add('A', 'on `A`', at(2, 'Loops repeat'));
  backend.add('Deleted', 'still here');
  const store = new NotesStore(backend, host);
  await store.load();
  return { backend, host, store };
}

const texts = (notes: journal.NoteDTO[]) => notes.map((note) => note.text);

describe('lists', () => {
  it('orders notes as they come in the graph', async () => {
    const { store } = await open();
    expect(texts(store.guideNotes)).toEqual(['summary', 'about the first', 'about the third']);
    expect(store.groups.map((g) => [g.guideId, g.notes.length])).toEqual([['B', 3], ['A', 1], ['', 1]]);
  });

  it('searches text, quotes and guide names', async () => {
    const { store } = await open();
    const search = (words: string) => {
      store.setSearch(words);
      return store.groups.flatMap((group) => texts(group.notes));
    };
    expect(search('ABOUT third')).toEqual(['about the third']);
    expect(search('loops')).toEqual(['on `A`']);
    expect(search('deleted')).toEqual(['still here']);
    expect(search('nothing')).toEqual([]);
  });
});

describe('marks', () => {
  it('finds the notes on some lines, wherever their text is now', async () => {
    const { host, store } = await open();
    expect(texts(store.notesOn(1, 1))).toEqual(['about the first']);
    expect(texts(store.notesOn(2, 4))).toEqual([]);
    host.guideLines = ['new', '', 'first', '', 'edited'];
    await store.load(); // the test's host isn't observable, so this is what makes the store look again
    expect(texts(store.notesOn(3, 3))).toEqual(['about the first']);
    expect(texts(store.notesOn(5, 5))).toEqual([]);
  });

  it('shows the first note on the lines', async () => {
    const { store } = await open();
    store.setView('all');
    store.showNotesOn(1, 5);
    expect(store.view).toBe('guide');
    expect(store.notes[store.revealing].text).toBe('about the first');
    store.revealed();
    expect(store.revealing).toBe('');
  });
});

describe('writing', () => {
  it('saves a note on the highlighted lines', async () => {
    const { backend, host, store } = await open();
    host.selectedRanges = [{ start: 3, end: 4 }];
    store.startNew();
    store.setDraftText('why?');
    await store.saveDraft();
    expect(store.draft).toBeNull();
    expect(Object.values(backend.saved).at(-1)).toMatchObject({
      guide_id: 'B',
      text: 'why?',
      passages: [{ start: 3, end: 3, quote: 'second' }]
    });
    expect(texts(store.guideNotes)).toContain('why?');
  });

  it('never drops a draft without asking', async () => {
    const { host, store } = await open();
    store.startNew();
    store.setDraftText('half a thought');
    host.selectedGuideId = 'A';
    store.startNew();
    store.startEdit(Object.values(store.notes)[0]);
    expect(store.draft).toMatchObject({ guideId: 'B', text: 'half a thought' });
    expect(store.draftProblem).toContain('before starting another');

    store.cancelDraft();
    expect(store.draft).not.toBeNull();
    store.keepWriting();
    store.cancelDraft();
    store.cancelDraft();
    expect(store.draft).toBeNull();

    store.startNew();
    store.cancelDraft(); // nothing to lose
    expect(store.draft).toBeNull();
  });

  it('keeps the draft when saving fails, and refuses an empty one', async () => {
    const { backend, store } = await open();
    store.startNew();
    await store.saveDraft();
    expect(Object.keys(backend.saved)).toHaveLength(5);
    store.setDraftText('x');
    backend.problem = 'disk full';
    await store.saveDraft();
    expect(store.draft?.text).toBe('x');
    expect(store.draftProblem).toBe("This wasn't saved: disk full");
    expect(store.saving).toBe(false);
  });

  it('keeps both versions when a note changed somewhere else', async () => {
    const { backend, store } = await open();
    const [note] = store.guideNotes;
    store.startEdit(note);
    store.setDraftText('mine');
    backend.change(note.id, { text: 'theirs' });
    await store.saveDraft();
    expect(store.draft?.text).toBe('mine');
    expect(store.draftProblem).toContain('changed or deleted');
    await store.saveDraft();
    expect(store.draft).toBeNull();
    expect(texts(store.guideNotes)).toEqual(expect.arrayContaining(['mine', 'theirs']));
  });

  it('saves under the new name when the guide was renamed meanwhile', async () => {
    const { backend, store } = await open();
    const [note] = store.guideNotes;
    store.startEdit(note);
    store.setDraftText('longer summary');
    backend.change(note.id, { guide_id: 'Beta' });
    await store.saveDraft();
    expect(store.draft).toBeNull();
    expect(backend.saved[note.id]).toMatchObject({ guide_id: 'Beta', text: 'longer summary' });
    expect(Object.keys(backend.saved)).toHaveLength(5);
  });
});

describe('saved notes', () => {
  it('attaches a note whose guide is gone to the highlighted lines', async () => {
    const { backend, host, store } = await open();
    const note = Object.values(store.notes).find((n) => n.guide_id === 'Deleted')!;
    await store.attach(note);
    expect(backend.saved[note.id].guide_id).toBe('Deleted');
    host.selectedRanges = [{ start: 1, end: 1 }];
    await store.attach(note);
    expect(store.notes[note.id]).toMatchObject({ guide_id: 'B', passages: [{ quote: 'first' }] });
  });

  it('deletes a note, but not a version it has not shown', async () => {
    const { backend, host, store } = await open();
    const [note, second] = store.guideNotes;
    await store.remove(note);
    expect(backend.saved[note.id]).toBeUndefined();
    expect(store.notes[note.id]).toBeUndefined();

    backend.change(second.id, { text: 'newer' });
    await store.remove(second);
    expect(host.errors).toHaveLength(1);
    expect(store.notes[second.id].text).toBe('newer');
  });

  it('keeps what it has when loading fails', async () => {
    const { backend, store } = await open();
    backend.loadNotes = async () => {
      throw new Error('damaged');
    };
    await store.load();
    expect(store.loadError).toBe('damaged');
    expect(store.count).toBe(5);
  });
});

describe('a draft of a note that changes elsewhere, once the page has seen the change', () => {
  async function edit() {
    const { backend, store } = await open();
    const note = store.guideNotes.find((n) => n.text === 'about the first')!;
    store.startEdit(note);
    store.setDraftText('mine');
    return { backend, store, id: note.id };
  }

  it('is kept apart from the other version', async () => {
    const { backend, store, id } = await edit();
    backend.change(id, { text: 'theirs' });
    await store.load();

    await store.saveDraft();
    expect(backend.saved[id].text).toBe('theirs');
    expect(store.draft?.text).toBe('mine');
    expect(store.draftProblem).toContain('separate note');

    await store.saveDraft();
    expect(texts(Object.values(backend.saved))).toEqual(expect.arrayContaining(['theirs', 'mine']));
  });

  it('can still be saved if the note is deleted', async () => {
    const { backend, store, id } = await edit();
    delete backend.saved[id];
    await store.load();

    await store.saveDraft();
    expect(store.draftProblem).toContain('separate note');
    await store.saveDraft();
    expect(Object.values(backend.saved).find((n) => n.text === 'mine')?.guide_id).toBe('B');
  });
});
