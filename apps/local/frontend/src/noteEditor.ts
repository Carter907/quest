import { makeAutoObservable, runInAction } from 'mobx';
import { ApiError, type Note, type NoteApi } from './api';

/** Edits one learner or teaching style. */
export class NoteEditor {
  name = '';
  description = '';
  text: string;
  /** The version being edited, or an empty string for a new note. */
  revision = '';
  /** Set when a save or delete was refused. `current` is the note on disk, or null if it was deleted. */
  conflict: { current: Note | null } | null = null;
  busy = false;
  error = '';
  /** The form's content when it was last empty, opened or saved. */
  private clean: string;

  constructor(
    private readonly api: Pick<NoteApi, 'read' | 'create' | 'save' | 'delete'>,
    starter: string
  ) {
    this.text = starter;
    this.clean = this.content;
    makeAutoObservable<NoteEditor, 'api'>(this, { api: false }, { autoBind: true });
  }

  private get content(): string {
    return JSON.stringify([this.isNew && this.name, this.description, this.text]);
  }

  get isNew(): boolean {
    return this.revision === '';
  }

  /** Whether there are changes that aren't saved. */
  get isDirty(): boolean {
    return this.content !== this.clean;
  }

  private show(note: Note) {
    this.name = note.name;
    this.description = note.description ?? '';
    this.text = note.text;
    this.revision = note.revision;
    this.conflict = null;
    this.error = '';
    this.clean = this.content;
  }

  async open(name: string) {
    this.show(await this.api.read(name));
  }

  /** Runs one change at a time. If someone else changed the note first, it finds the newer version instead. */
  private async change(action: () => Promise<void>): Promise<boolean> {
    if (this.busy || this.conflict) return false;
    this.busy = true;
    this.error = '';
    try {
      await action();
      return true;
    } catch (err) {
      const refused = !this.isNew && err instanceof ApiError && [404, 409].includes(err.status);
      const current = refused ? await this.readCurrent() : undefined;
      runInAction(() => {
        if (current === undefined) this.error = (err as Error).message;
        else this.conflict = { current };
      });
      return false;
    } finally {
      runInAction(() => {
        this.busy = false;
      });
    }
  }

  /** Returns the note on disk, null if it's gone, or undefined if that can't be found out. */
  private async readCurrent(): Promise<Note | null | undefined> {
    try {
      return await this.api.read(this.name);
    } catch (err) {
      return err instanceof ApiError && err.status === 404 ? null : undefined;
    }
  }

  /** Returns whether the note was saved. */
  save(): Promise<boolean> {
    return this.change(async () => {
      const { name, description, text } = this;
      const saved = this.isNew
        ? await this.api.create({ name, description, text })
        : await this.api.save(name, { description, text }, this.revision);
      runInAction(() => {
        this.name = saved.name;
        this.revision = saved.revision;
        // The user may have typed more during the save.
        this.clean = JSON.stringify([false, description, text]);
      });
    });
  }

  /** Returns whether the note is gone. */
  async delete(): Promise<boolean> {
    if (await this.change(() => this.api.delete(this.name, this.revision))) return true;
    return this.conflict !== null && this.conflict.current === null;
  }

  /** Forgets the user's edits, so that leaving the page gives no warning. */
  discard() {
    this.clean = this.content;
  }

  /** Drops the user's edits after an outside change. */
  reloadFromDisk() {
    if (this.conflict?.current) this.show(this.conflict.current);
  }

  /** Keeps the user's edits after an outside change, so the next save replaces it, or adds a deleted note back. */
  keepLocalEdits() {
    if (!this.conflict) return;
    const { current } = this.conflict;
    this.revision = current?.revision ?? '';
    this.conflict = null;
    if (current) this.clean = JSON.stringify([false, current.description ?? '', current.text]);
  }
}
