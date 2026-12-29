import type { journal } from '../../models';
import { NoteOutdatedError, type NoteInput, type NotesBackend } from './notesBackend';

export const NOTES_KEY = 'qst_notes_v1';

function isNote(value: any): value is journal.NoteDTO {
  return (
    value !== null &&
    typeof value === 'object' &&
    [value.id, value.guide_id, value.text, value.created_at, value.updated_at].every(
      (field) => typeof field === 'string'
    ) &&
    (value.passages === undefined ||
      (Array.isArray(value.passages) &&
        value.passages.every(
          (p: any) =>
            Number.isInteger(p?.start) && Number.isInteger(p?.end) && typeof p.quote === 'string'
        )))
  );
}

function read(): Record<string, journal.NoteDTO> {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(NOTES_KEY);
  } catch {
    return {}; // the browser blocks storage, so there can't be any
  }
  if (raw === null) return {};
  try {
    const notes = JSON.parse(raw);
    if (Object.values(notes).every(isNote)) return notes;
  } catch {
    // Fall through, because saving over notes that can't be read would lose them.
  }
  throw new Error("The notes saved in this browser can't be read.");
}

function write(notes: Record<string, journal.NoteDTO>) {
  try {
    window.localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    throw new Error("This browser didn't save it. Its storage may be full or turned off.");
  }
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Returns the time now, or just after the last version if the clock hasn't passed it. */
function nextVersion(last?: string): string {
  const earliest = last ? Date.parse(last) + 1 : 0;
  return new Date(Math.max(Date.now(), earliest || 0)).toISOString();
}

/** Keeps notes in this browser. Follows the rules of packages/qst-core/journal. */
export class BrowserNotes implements NotesBackend {
  async loadNotes(): Promise<Record<string, journal.NoteDTO>> {
    return read();
  }

  async saveNote({ id, guide_id, passages, text, updated_at }: NoteInput): Promise<journal.NoteDTO> {
    // Read again each time, because another tab may have saved a note.
    const notes = read();
    const saved = id ? notes[id] : undefined;
    if (id && saved?.updated_at !== updated_at) throw new NoteOutdatedError();
    const now = nextVersion(saved?.updated_at);
    const note: journal.NoteDTO = {
      id: id ?? newId(),
      guide_id,
      ...(passages?.length ? { passages } : {}),
      text,
      created_at: saved?.created_at ?? now,
      updated_at: now
    };
    write({ ...notes, [note.id]: note });
    return note;
  }

  async deleteNote(id: string, updatedAt: string): Promise<void> {
    const { [id]: saved, ...others } = read();
    if (saved?.updated_at !== updatedAt) throw new NoteOutdatedError();
    write(others);
  }
}
