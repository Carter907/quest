import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { renderNote } from '../../markdown';
import type { journal } from '../../models';
import { formatRanges } from '../../stores/segments';
import type { NotesStore } from '../../stores/viewer/notesStore';
import MarkdownView from '../shared/MarkdownView';
import { useViewer } from './useViewer';

const LINK_CLASS =
  'bg-transparent border-0 border-b border-transparent p-0 text-[11px] text-muted cursor-pointer hover:text-accent hover:border-b-accent disabled:opacity-50 disabled:cursor-default';

function Quote({ passages }: { passages: journal.PassageDTO[] }) {
  return (
    <blockquote className="m-0 pl-2 border-l-2 border-border-focus text-[11.5px] leading-[1.45] text-muted whitespace-pre-wrap break-words line-clamp-4">
      {passages.map((passage) => passage.quote).join('\n…\n')}
    </blockquote>
  );
}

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
      className="bg-card border border-accent rounded-[2px] p-2.5 flex flex-col gap-2 min-w-0"
      onKeyDown={onKeyDown}
    >
      <div className="flex justify-between gap-2 min-w-0">
        <span className="field-label">{draft.id ? 'Edit note' : 'New note'}</span>
        {draft.passages.length === 0 && <span className="text-[11px] text-dim">Whole guide</span>}
      </div>
      {draft.guideId !== studio.selectedGuideId && (
        <div className="text-[11px] text-muted break-words">On {draft.guideId}</div>
      )}
      {draft.passages.length > 0 && <Quote passages={draft.passages} />}
      <textarea
        ref={inputRef}
        className="input-field w-full"
        rows={6}
        aria-label="Note"
        placeholder="Write a note. Markdown and $math$ work."
        value={draft.text}
        disabled={notes.saving}
        onChange={(e) => notes.setDraftText(e.target.value)}
      />
      {notes.draftProblem && (
        <div role="alert" className="text-[11.5px] text-status-error leading-[1.4]">
          {notes.draftProblem}
        </div>
      )}
      {notes.confirmingDiscard ? (
        <div className="flex flex-wrap items-center gap-2" role="alert">
          <span className="text-[11.5px] text-main">Discard your changes?</span>
          <button type="button" className="btn btn-danger btn-sm" onClick={notes.cancelDraft}>
            Discard
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={notes.keepWriting}>
            Keep writing
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={notes.saving || !draft.text.trim()}
            onClick={() => void notes.saveDraft()}
            title="Save (Ctrl+Enter)"
          >
            {notes.saving ? 'Saving…' : 'Save'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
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
      className="bg-card border border-border rounded-[2px] p-2.5 flex flex-col gap-1.5 min-w-0 focus:outline-none focus:border-accent"
    >
      {homeless || isDetached ? (
        <span className="font-mono text-[11px] text-status-warn break-words">
          {homeless ? note.guide_id : label}
        </span>
      ) : (
        <button
          type="button"
          className="self-start bg-transparent border-0 border-b border-transparent p-0 font-mono text-[11px] text-accent cursor-pointer hover:border-b-accent"
          onClick={() => void studio.openNote(note)}
          title={saved.length > 0 ? 'Show this passage' : 'Open this guide'}
        >
          {label}
        </button>
      )}
      {homeless ? (
        saved.length > 0 && <Quote passages={saved} />
      ) : missing.length > 0 ? (
        <>
          <Quote passages={missing} />
          <span className="text-[11px] text-dim">This text isn't in the guide any more.</span>
        </>
      ) : null}
      <MarkdownView
        html={html}
        className="qst-prose min-w-0 text-[12.5px] leading-[1.55] break-words [&_img]:max-w-full"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={LINK_CLASS} onClick={() => notes.startEdit(note)}>
          Edit
        </button>
        {(homeless || missing.length > 0) && (
          <button
            type="button"
            className={LINK_CLASS}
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
    <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-3">
      <div className="flex flex-wrap justify-between items-center gap-2">
        <div className="editorial-tab-group" role="group" aria-label="Which notes to show">
          {(['guide', 'all'] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={notes.view === view}
              className={`editorial-tab editorial-tab-sm ${notes.view === view ? 'is-active' : ''}`}
              onClick={() => notes.setView(view)}
            >
              {view === 'guide' ? 'This guide' : 'All notes'}
              <span className="font-mono text-[10px] text-dim">
                {view === 'guide' ? notes.guideNotes.length : notes.count}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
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
          guideNotes.map((note) => <NoteCard key={note.id} note={note} notes={notes} />)
        ) : (
          !notes.draft && (
            <p className="m-0 py-4 text-xs text-dim text-center leading-[1.5]">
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
            <section key={group.guideId} className="flex flex-col gap-2 min-w-0">
              <h3 className="m-0 font-serif text-[14px] font-semibold text-main break-words">
                {group.guideId || 'Guides no longer here'}
              </h3>
              {visible(group.notes).map((note) => (
                <NoteCard key={note.id} note={note} notes={notes} homeless={!group.guideId} />
              ))}
            </section>
          ))}
          {groups.length === 0 && (
            <p className="m-0 py-4 text-xs text-dim text-center">
              {notes.count > 0 ? 'No notes match.' : 'No notes in this graph yet.'}
            </p>
          )}
        </>
      )}
    </div>
  );
});

export default NotesPanel;
