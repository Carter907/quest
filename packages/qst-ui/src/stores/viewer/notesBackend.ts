import type { journal } from '../../models';

/** A note to save. One without an `id` is new. For the others, `updated_at` is from when the note was read. */
export type NoteInput = Pick<journal.NoteDTO, 'guide_id' | 'passages' | 'text'> &
  Partial<Pick<journal.NoteDTO, 'id' | 'updated_at'>>;

/** Keeps the reader's notes. Unlike progress, each method must fail if it can't do its work, so no writing is lost. */
export interface NotesBackend {
  loadNotes(): Promise<Record<string, journal.NoteDTO>>;
  /** Fails with {@link NoteOutdatedError} if the note has been changed or deleted since it was read. */
  saveNote(note: NoteInput): Promise<journal.NoteDTO>;
  /** Fails like {@link saveNote}. */
  deleteNote(id: string, updatedAt: string): Promise<void>;
  /**
   * Adds the notes that are missing here, and replaces those that are older here. Returns how many that was.
   * Omit when the app can't import progress.
   */
  importNotes?(notes: journal.NoteDTO[]): Promise<number>;
}

export function isNote(value: any): value is journal.NoteDTO {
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

export class NoteOutdatedError extends Error {
  constructor() {
    super('This note was changed or deleted somewhere else.');
  }
}
