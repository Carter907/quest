import { useEffect, useRef, useState } from 'react';
import type { StyleUses } from './api';

function describeUses({ graphs, unread }: StyleUses): string {
  const sentences = [
    graphs.length > 0
      ? `Plans in ${graphs.join(', ')} use it, and will need another style.`
      : 'No plan that can be read uses it.'
  ];
  if (unread.length > 0) {
    sentences.push(`Some plans in ${unread.join(', ')} can’t be read, so they may use it too.`);
  } else if (graphs.length === 0) {
    sentences[0] = 'No graph’s plans use it.';
  }
  return sentences.join(' ');
}

export interface DeleteNoteDialogProps {
  name: string;
  /** How the user could get it back, if at all. */
  recovery: string;
  /** Finds what uses it. Leave it out if nothing can. */
  loadUses?: () => Promise<StyleUses>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

/** Asks before deleting a learner or teaching style. */
export default function DeleteNoteDialog({
  name,
  recovery,
  loadUses,
  onDelete,
  onClose
}: DeleteNoteDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [uses, setUses] = useState(loadUses ? 'Checking which graphs use it…' : '');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
    loadUses?.().then(
      (found) => setUses(describeUses(found)),
      (err: Error) => setUses(`Can’t tell which graphs use it: ${err.message}`)
    );
    // The dialog is made anew each time it opens.
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-note-title"
      className="m-auto p-0 w-[420px] max-w-[calc(100vw-32px)] bg-surface text-body border border-border rounded-[2px] shadow-[var(--shadow-popover)] backdrop:bg-scrim-strong"
      onClose={onClose}
    >
      <div className="px-4 py-3 border-b border-border bg-card">
        <h2
          id="delete-note-title"
          className="m-0 font-serif text-[15px] font-semibold text-main wrap-anywhere"
        >
          Delete {name}?
        </h2>
      </div>
      <div className="px-4 py-3 flex flex-col gap-2 text-[13px] leading-[1.6]">
        {uses && (
          <p className="m-0 wrap-anywhere" aria-live="polite">
            {uses}
          </p>
        )}
        <p className="m-0">{recovery}</p>
      </div>
      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          autoFocus
          className="btn btn-secondary"
          onClick={() => dialog.current?.close()}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={deleting}
          onClick={() => {
            setDeleting(true);
            void onDelete();
          }}
        >
          Delete
        </button>
      </div>
    </dialog>
  );
}
