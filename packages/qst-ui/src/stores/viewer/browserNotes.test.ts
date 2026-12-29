import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserNotes, NOTES_KEY } from './browserNotes';
import { NoteOutdatedError } from './notesBackend';

let stored: Map<string, string>;
let full: boolean;
const notes = new BrowserNotes();

beforeEach(() => {
  stored = new Map();
  full = false;
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (full) throw new Error('QuotaExceededError');
        stored.set(key, value);
      }
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('BrowserNotes', () => {
  it('saves, edits and deletes', async () => {
    const passages = [{ start: 1, end: 2, quote: 'a\nb' }];
    const first = await notes.saveNote({ guide_id: 'A', passages, text: 'one' });
    const other = await notes.saveNote({ guide_id: 'A', passages: [], text: 'two' });
    expect(other).not.toHaveProperty('passages');
    const edited = await notes.saveNote({ ...first, text: 'better' });
    expect(edited).toMatchObject({ id: first.id, passages, created_at: first.created_at });
    expect(edited.updated_at > first.updated_at).toBe(true);
    expect(await notes.loadNotes()).toEqual({ [first.id]: edited, [other.id]: other });

    await expect(notes.saveNote({ ...first, text: 'old' })).rejects.toThrow(NoteOutdatedError);
    await expect(notes.deleteNote(first.id, first.updated_at)).rejects.toThrow(NoteOutdatedError);
    await notes.deleteNote(first.id, edited.updated_at);
    await expect(notes.saveNote(edited)).rejects.toThrow(NoteOutdatedError);
    expect(await notes.loadNotes()).toEqual({ [other.id]: other });
  });

  it('imports notes that are missing or older here', async () => {
    const note = (id: string, text: string, updated_at: string) => ({
      id,
      guide_id: 'A',
      text,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at
    });
    const day = (n: number) => `2026-01-0${n}T00:00:00.000Z`;
    await notes.importNotes([note('old', 'here', day(1)), note('new', 'here', day(3))]);

    const backup = [
      note('old', 'backup', day(2)),
      note('new', 'backup', day(2)),
      note('missing', 'backup', day(1))
    ];
    expect(await notes.importNotes(backup)).toBe(2);
    expect(await notes.importNotes(backup)).toBe(0);
    const { old, new: newer, missing } = await notes.loadNotes();
    expect([old.text, newer.text, missing.text]).toEqual(['backup', 'here', 'backup']);
  });

  it('says when the browser does not save', async () => {
    full = true;
    await expect(notes.saveNote({ guide_id: 'A', text: 'x' })).rejects.toThrow("didn't save");
  });

  it('leaves notes it cannot read alone', async () => {
    for (const damaged of ['{oops', 'null', '{"n":{"id":"n"}}']) {
      stored.set(NOTES_KEY, damaged);
      await expect(notes.loadNotes()).rejects.toThrow("can't be read");
      await expect(notes.saveNote({ guide_id: 'A', text: 'x' })).rejects.toThrow("can't be read");
      expect(stored.get(NOTES_KEY)).toBe(damaged);
    }
  });
});
