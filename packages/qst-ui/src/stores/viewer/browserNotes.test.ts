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
