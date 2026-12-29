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
}

export class NoteOutdatedError extends Error {
  constructor() {
    super('This note was changed or deleted somewhere else.');
  }
}
