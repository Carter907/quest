import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderNote } from '../../markdown';
import type { journal } from '../../models';
import { formatRanges } from '../../stores/segments';
import type { NotesStore } from '../../stores/viewer/notesStore';
import MarkdownView from '../shared/MarkdownView';
import { useViewer } from './useViewer';

const LINK_CLASS =
  'bg-transparent border-none p-0 text-xs text-muted cursor-pointer underline decoration-border-focus underline-offset-[3px] hover:text-main hover:decoration-current disabled:opacity-50 disabled:cursor-default';

/** The passages a note is about, as they look in the guide. A long one scrolls. */
const Quote = observer(function Quote({
  passages,
  guideId
}: {
  passages: journal.PassageDTO[];
  guideId: string;
}) {
  const studio = useViewer();
  const html = useMemo(
    () => renderNote(passages.map((passage) => passage.quote).join('\n\n…\n\n')),
    [passages]
  );
  return (
    <blockquote
      className="m-0 pl-3 border-l border-border-focus max-h-[108px] overflow-y-auto"
      tabIndex={0}
      aria-label="Passage"
    >
      <MarkdownView
        html={html}
        imageDir={studio.graph?.guides?.find((guide) => guide.id === guideId)?.folder_path ?? ''}
        className="qst-prose qst-prose-compact min-w-0 text-[12.5px] leading-[1.5] !text-muted break-words [&_:is(h1,h2,h3,h4)]:text-[13px] [&_.katex]:!text-muted [&_img]:max-w-full"
      />
    </blockquote>
  );
});

const DraftEditor = observer(function DraftEditor({ notes }: { notes: NotesStore }) {
  const studio = useViewer();
  const { draft } = notes;
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Opening another draft reuses this editor.
  useEffect(() => {
    const input = inputRef.current;
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  }, [draft]);

  if (!draft) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // it would also close the panel on a narrow screen
      if (notes.confirmingDiscard) notes.keepWriting();
      else notes.cancelDraft();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void notes.saveDraft();
    }
  };

  return (
    <div
      className="flex flex-col gap-2.5 min-w-0"
      onKeyDown={onKeyDown}
    >
      <div className="flex justify-between items-baseline gap-2 min-w-0 text-xs">
        <h4 className="m-0 font-sans text-xs font-semibold text-main">
          {draft.id ? 'Edit note' : 'New note'}
        </h4>
        {draft.passages.length === 0 && <span className="text-muted">Whole guide</span>}
      </div>
      {draft.guideId !== studio.selectedGuideId && (
        <div className="text-xs text-muted break-words">On {draft.guideId}</div>
      )}
      {draft.passages.length > 0 && <Quote passages={draft.passages} guideId={draft.guideId} />}
      <textarea
        ref={inputRef}
        className="input-field w-full !text-[13.5px] !leading-[1.5] !p-2.5"
        rows={6}
        aria-label="Note"
        placeholder="Write a note. Markdown and $math$ work."
        value={draft.text}
        disabled={notes.saving}
        onChange={(e) => notes.setDraftText(e.target.value)}
      />
      {notes.draftProblem && (
        <div role="alert" className="text-xs text-status-error leading-[1.4]">
          {notes.draftProblem}
        </div>
      )}
      {notes.confirmingDiscard ? (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <span className="w-full text-xs text-main">Discard your changes?</span>
          <button type="button" className="btn btn-danger" onClick={notes.cancelDraft}>
            Discard
          </button>
          <button type="button" className="btn btn-secondary" onClick={notes.keepWriting}>
            Keep writing
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={notes.saving || !draft.text.trim()}
            onClick={() => void notes.saveDraft()}
            title="Save (Ctrl+Enter)"
          >
            {notes.saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={notes.saving}
            onClick={notes.cancelDraft}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
});

const NoteCard = observer(function NoteCard({
  note,
  notes,
  homeless = false
}: {
  note: journal.NoteDTO;
  notes: NotesStore;
  /** Whether the note's guide is gone. */
  homeless?: boolean;
}) {
  const studio = useViewer();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const cardRef = useRef<HTMLElement | null>(null);
  const revealing = notes.revealing === note.id;
  useEffect(() => {
    if (!revealing) return;
    cardRef.current?.scrollIntoView({ block: 'nearest' });
    cardRef.current?.focus({ preventScroll: true });
    notes.revealed();
  }, [revealing, notes]);

  const html = useMemo(() => renderNote(note.text), [note.text]);
  const place = notes.places.get(note.id);
  const missing = place?.missing ?? [];
  const isDetached = missing.length > 0 && place?.ranges.length === 0;
  const saved = note.passages ?? [];

  let label = 'Whole guide';
  if (isDetached) label = 'Detached';
  else if (place?.ranges.length) label = `L${formatRanges(place.ranges)}`;
  else if (saved.length > 0) label = `L${formatRanges(saved)}`;

  return (
    <article
      ref={cardRef}
      tabIndex={-1}
      className="-mx-2 px-2 py-3 flex flex-col gap-2 min-w-0 border-t border-border focus:outline-none focus:bg-selection"
    >
      <div className="flex justify-between items-baseline gap-3 min-w-0">
        {homeless || isDetached ? (
          <span className="min-w-0 text-xs font-semibold text-status-warn break-words">
            {homeless ? note.guide_id : label}
          </span>
        ) : (
          <button
            type="button"
            className="min-w-0 bg-transparent border-none p-0 text-left text-xs font-semibold text-body cursor-pointer underline decoration-border-focus underline-offset-[3px] hover:text-main hover:decoration-current"
            onClick={() => void studio.openNote(note)}
            title={saved.length > 0 ? 'Show this passage' : 'Open this guide'}
          >
            {label}
          </button>
        )}
        <div className="shrink-0 flex items-center gap-3">
          <button type="button" className={LINK_CLASS} onClick={() => notes.startEdit(note)}>
            Edit
          </button>
          <button
            type="button"
            className={`${LINK_CLASS} ${confirmingDelete ? '!text-status-error' : ''}`}
            onClick={() => {
              if (confirmingDelete) void notes.remove(note);
              setConfirmingDelete(!confirmingDelete);
            }}
            onBlur={() => setConfirmingDelete(false)}
          >
            {confirmingDelete ? 'Click again to delete' : 'Delete'}
          </button>
        </div>
      </div>
      {homeless ? (
        saved.length > 0 && <Quote passages={saved} guideId={note.guide_id} />
      ) : missing.length > 0 ? (
        <>
          <Quote passages={missing} guideId={note.guide_id} />
          <span className="text-xs text-muted">This text isn't in the guide any more.</span>
        </>
      ) : null}
      <MarkdownView
        html={html}
        className="qst-prose min-w-0 text-[13.5px] leading-[1.55] break-words [&_img]:max-w-full"
      />
      {(homeless || missing.length > 0) && (
        <button
          type="button"
          className={`${LINK_CLASS} self-start`}
          disabled={!notes.canAttach}
          onClick={() => void notes.attach(note)}
          title={
            notes.canAttach
              ? 'Move this note to the highlighted lines'
              : 'First click a line number in a guide to highlight it'
          }
        >
          Attach to highlight
        </button>
      )}
    </article>
  );
});

/** The reader's notes on the open guide or the whole graph. */
const NotesPanel = observer(function NotesPanel({ notes }: { notes: NotesStore }) {
  const studio = useViewer();
  const editing = notes.draft?.id;
  const highlighted = studio.selectedRanges.length > 0;
  // The note being edited is already shown in the editor.
  const visible = (list: journal.NoteDTO[]) => list.filter((note) => note.id !== editing);
  const guideNotes = visible(notes.guideNotes);
  const groups = notes.groups;

  return (
    <div className="flex-1 overflow-y-auto px-4 pt-3 pb-[calc(16px+var(--corner-space))] flex flex-col gap-4">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="editorial-tab-group" role="group" aria-label="Which notes to show">
          {(['guide', 'all'] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={notes.view === view}
              className={`editorial-tab ${notes.view === view ? 'is-active' : ''}`}
              onClick={() => notes.setView(view)}
            >
              {view === 'guide' ? 'This guide' : 'All notes'}
              <span className="text-[11px] font-normal text-muted">
                {view === 'guide' ? notes.guideNotes.length : notes.count}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!studio.selectedGuide}
          onClick={notes.startNew}
          title={highlighted ? 'Write about the highlighted lines' : 'Write about the whole guide'}
        >
          New note
        </button>
      </div>

      {notes.loadError && (
        <div role="alert" className="text-xs text-status-error leading-[1.5]">
          Your notes couldn't be loaded: {notes.loadError}
        </div>
      )}

      {notes.draft && <DraftEditor notes={notes} />}

      {notes.view === 'guide' ? (
        guideNotes.length > 0 ? (
          <div className="flex flex-col min-w-0">
            {guideNotes.map((note) => (
              <NoteCard key={note.id} note={note} notes={notes} />
            ))}
          </div>
        ) : (
          !notes.draft && (
            <p className="m-0 py-4 text-xs text-muted text-center leading-[1.5]">
              No notes on this guide yet. Click a line number to highlight a passage, then choose Add
              note.
            </p>
          )
        )
      ) : (
        <>
          {notes.count > 0 && (
            <input
              type="search"
              className="input-field"
              aria-label="Search notes"
              placeholder="Search notes"
              value={notes.search}
              onChange={(e) => notes.setSearch(e.target.value)}
            />
          )}
          {groups.map((group) => (
            <section key={group.guideId} className="flex flex-col min-w-0">
              <h3 className="m-0 mb-2 font-serif text-[15px] font-semibold text-main break-words">
                {group.guideId || 'Guides no longer here'}
              </h3>
              {visible(group.notes).map((note) => (
                <NoteCard key={note.id} note={note} notes={notes} homeless={!group.guideId} />
              ))}
            </section>
          ))}
          {groups.length === 0 && (
            <p className="m-0 py-4 text-xs text-muted text-center">
              {notes.count > 0 ? 'No notes match.' : 'No notes in this graph yet.'}
            </p>
          )}
        </>
      )}
    </div>
  );
});

export default NotesPanel;
