import { makeAutoObservable, runInAction } from 'mobx';
import type { journal } from '../../models';
import { rangesOverlap, type LineRange } from '../segments';
import { locateNote, quoteRanges, type NotePlace } from './noteAnchors';
import { NoteOutdatedError, type NotesBackend } from './notesBackend';

export interface NotesStoreHost {
  readonly selectedGuideId: string;
  /** The lines of the selected guide, or null while it loads. */
  readonly guideLines: readonly string[] | null;
  readonly selectedRanges: readonly LineRange[];
  /** Every guide in the graph, in the order they're listed. */
  readonly guideIds: readonly string[];
  showTab(): void;
  reportError(message: string): void;
}

/** A note being written. */
export interface NoteDraft {
  /** The note being edited, or empty for a new one. */
  id: string;
  guideId: string;
  passages: journal.PassageDTO[];
  text: string;
  /** The text before any changes. */
  original: string;
}

export interface NoteGroup {
  /** Empty for the notes on guides that the graph no longer has. */
  guideId: string;
  notes: journal.NoteDTO[];
}

/** The reader's notes on a graph, and the one they are writing. */
export class NotesStore {
  private readonly backend: NotesBackend;
  private readonly host: NotesStoreHost;
  /** Counts changes, so that a slow load can't undo a save. */
  private changes = 0;

  notes: Record<string, journal.NoteDTO> = {};
  loadError = '';
  view: 'guide' | 'all' = 'guide';
  /** The note to bring into view, until the page has done so. */
  revealing = '';
  search = '';
  draft: NoteDraft | null = null;
  draftProblem = '';
  /** Whether the reader has been asked if they want to lose the draft. */
  confirmingDiscard = false;
  saving = false;

  constructor(backend: NotesBackend, host: NotesStoreHost) {
    this.backend = backend;
    this.host = host;
    makeAutoObservable<NotesStore, 'backend' | 'host' | 'changes'>(
      this,
      { backend: false, host: false, changes: false },
      { autoBind: true }
    );
  }

  async load() {
    const { changes } = this;
    try {
      const notes = await this.backend.loadNotes();
      runInAction(() => {
        if (changes === this.changes) this.notes = notes;
        this.loadError = '';
      });
    } catch (err) {
      runInAction(() => {
        this.loadError = (err as Error).message;
      });
    }
  }

  // --- Lists ---

  setView(view: 'guide' | 'all') {
    this.view = view;
  }

  setSearch(search: string) {
    this.search = search;
  }

  /** Where each of the open guide's notes is now. Empty while the guide loads. */
  get places(): Map<string, NotePlace> {
    const { guideLines, selectedGuideId } = this.host;
    if (!guideLines) return new Map();
    return new Map(
      Object.values(this.notes)
        .filter((note) => note.guide_id === selectedGuideId)
        .map((note) => [note.id, locateNote(guideLines, note)])
    );
  }

  /** The open guide's notes, in reading order. */
  get guideNotes(): journal.NoteDTO[] {
    return this.sort(
      Object.values(this.notes).filter((note) => note.guide_id === this.host.selectedGuideId)
    );
  }

  /** The open guide's notes that are about any of these lines. */
  notesOn(start: number, end: number): journal.NoteDTO[] {
    return this.guideNotes.filter((note) =>
      rangesOverlap(this.places.get(note.id)?.ranges ?? [], start, end)
    );
  }

  /** Opens the tab at the first note on these lines. */
  showNotesOn(start: number, end: number) {
    this.host.showTab();
    this.view = 'guide';
    this.revealing = this.notesOn(start, end)[0]?.id ?? '';
  }

  revealed() {
    this.revealing = '';
  }

  get count(): number {
    return Object.keys(this.notes).length;
  }

  /** Every note that matches the search, by guide. */
  get groups(): NoteGroup[] {
    const words = this.search.toLowerCase().split(/\s+/).filter(Boolean);
    const byGuide = new Map<string, journal.NoteDTO[]>(this.host.guideIds.map((id) => [id, []]));
    const homeless: journal.NoteDTO[] = [];
    for (const note of Object.values(this.notes)) {
      const quotes = (note.passages ?? []).map((passage) => passage.quote);
      const content = [note.guide_id, note.text, ...quotes].join('\n').toLowerCase();
      if (words.every((word) => content.includes(word))) {
        (byGuide.get(note.guide_id) ?? homeless).push(note);
      }
    }
    homeless.sort((a, b) => a.guide_id.localeCompare(b.guide_id));
    return [
      ...[...byGuide].map(([guideId, notes]) => ({ guideId, notes: this.sort(notes) })),
      { guideId: '', notes: homeless }
    ].filter((group) => group.notes.length > 0);
  }

  private sort(notes: journal.NoteDTO[]): journal.NoteDTO[] {
    const line = (note: journal.NoteDTO) =>
      this.places.get(note.id)?.ranges[0]?.start ?? note.passages?.[0]?.start ?? 0;
    return [...notes].sort(
      (a, b) => line(a) - line(b) || a.created_at.localeCompare(b.created_at)
    );
  }

  // --- Writing ---

  get draftChanged(): boolean {
    return this.draft !== null && this.draft.text !== this.draft.original;
  }

  /** Starts a note on the highlighted lines, or on the whole guide if there are none. */
  startNew() {
    this.host.showTab();
    const { guideLines, selectedGuideId, selectedRanges } = this.host;
    if (!guideLines || this.keepDraft()) return;
    this.open({
      id: '',
      guideId: selectedGuideId,
      passages: quoteRanges(guideLines, selectedRanges),
      text: '',
      original: ''
    });
  }

  startEdit(note: journal.NoteDTO) {
    if (this.draft?.id === note.id || this.keepDraft()) return;
    const { id, guide_id: guideId, passages = [], text } = note;
    this.open({ id, guideId, passages, text, original: text });
  }

  private open(draft: NoteDraft) {
    this.draft = draft;
    this.draftProblem = '';
    this.confirmingDiscard = false;
  }

  /** Protects an unsaved draft from being replaced by another. */
  private keepDraft(): boolean {
    if (!this.draftChanged) return false;
    this.draftProblem = 'Save or cancel this note before starting another.';
    return true;
  }

  setDraftText(text: string) {
    if (!this.draft) return;
    this.draft.text = text;
    this.draftProblem = '';
    this.confirmingDiscard = false;
  }

  /** Closes the draft, but asks first if that would lose something. */
  cancelDraft() {
    if (this.saving) return;
    if (this.draftChanged && !this.confirmingDiscard) {
      this.confirmingDiscard = true;
    } else {
      this.draft = null;
      this.confirmingDiscard = false;
    }
  }

  keepWriting() {
    this.confirmingDiscard = false;
  }

  async saveDraft() {
    const { draft } = this;
    if (!draft?.text.trim() || this.saving) return;
    this.saving = true;
    this.draftProblem = '';
    this.confirmingDiscard = false;
    try {
      const note = await this.saveText(draft);
      runInAction(() => {
        this.keep(note);
        this.draft = null;
      });
    } catch (err) {
      runInAction(() => {
        if (err instanceof NoteOutdatedError) {
          draft.id = '';
          this.draftProblem = `${err.message} Save again to keep yours as a separate note.`;
        } else {
          this.draftProblem = `This wasn't saved: ${(err as Error).message}`;
        }
      });
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }

  private async saveText(draft: NoteDraft): Promise<journal.NoteDTO> {
    const { id, guideId: guide_id, passages, text } = draft;
    if (!id) return this.backend.saveNote({ guide_id, passages, text });
    try {
      return await this.backend.saveNote(this.edited(draft));
    } catch (err) {
      if (!(err instanceof NoteOutdatedError)) throw err;
      // Renaming a guide also makes a new version of its notes, and the text is still what was edited.
      await this.load();
      return this.backend.saveNote(this.edited(draft));
    }
  }

  /** The latest version of the draft's note, with the draft's text. Fails if that would lose another change. */
  private edited(draft: NoteDraft): journal.NoteDTO {
    const note = this.notes[draft.id];
    if (note?.text !== draft.original) throw new NoteOutdatedError();
    return { ...note, text: draft.text };
  }

  private keep(note: journal.NoteDTO) {
    this.changes++;
    this.notes = { ...this.notes, [note.id]: note };
  }

  // --- Changing saved notes ---

  /** Whether there is something for {@link attach} to attach a note to. */
  get canAttach(): boolean {
    return this.host.guideLines !== null && this.host.selectedRanges.length > 0;
  }

  /** Moves a note to the highlighted lines, for when its passage or guide is gone. */
  async attach(note: journal.NoteDTO) {
    const { guideLines, selectedGuideId, selectedRanges } = this.host;
    if (!guideLines) return;
    const passages = quoteRanges(guideLines, selectedRanges);
    if (passages.length === 0) return;
    await this.change(async () => {
      this.keep(await this.backend.saveNote({ ...note, guide_id: selectedGuideId, passages }));
    });
  }

  async remove(note: journal.NoteDTO) {
    await this.change(async () => {
      await this.backend.deleteNote(note.id, note.updated_at);
      runInAction(() => {
        this.changes++;
        const { [note.id]: _, ...others } = this.notes;
        this.notes = others;
        if (this.draft?.id === note.id) this.draft = null;
      });
    });
  }

  /** Adds notes from a backup, and returns how many were new or newer than the ones here. */
  async importNotes(notes: journal.NoteDTO[]): Promise<number> {
    const count = (await this.backend.importNotes?.(notes)) ?? 0;
    this.changes++;
    await this.load();
    return count;
  }

  private async change(make: () => Promise<void>) {
    try {
      await make();
    } catch (err) {
      this.host.reportError((err as Error).message);
      if (err instanceof NoteOutdatedError) await this.load();
    }
  }
}
