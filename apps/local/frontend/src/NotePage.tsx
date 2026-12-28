import { useEffect, useMemo, useRef, useState } from 'react';
import { configure } from 'mobx';
import { observer } from 'mobx-react-lite';
import { renderMarkdownWithLatex } from '@qst/ui/markdown';
import { NoteApi } from './api';
import DeleteNoteDialog from './DeleteNoteDialog';
import { NoteEditor } from './noteEditor';
import { NOTE_KINDS } from './noteKinds';
import { notePath, sectionPath, type NoteKind } from './routes';

configure({ enforceActions: 'never' });

function Preview({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdownWithLatex(text), [text]);
  if (!html) return <p className="m-0 text-[13px] text-dim">Nothing to preview yet.</p>;
  return (
    <div
      className="qst-prose min-w-0 leading-[1.6] [&_img]:max-w-full"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export interface NotePageProps {
  /** The ID of the open library, which holds the teaching styles. */
  library: string;
  kind: NoteKind;
  /** Null for a new note. */
  name: string | null;
}

/** Writes or edits one learner or teaching style. */
const NotePage = observer(function NotePage({ library, kind, name }: NotePageProps) {
  const words = NOTE_KINDS[kind];
  const [api] = useState(() => new NoteApi(kind, library));
  const [editor] = useState(() => new NoteEditor(api, words.starter));
  const [ready, setReady] = useState(name === null);
  const [loadError, setLoadError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (name === null) return;
    editor.open(name).then(
      () => setReady(true),
      (err: Error) => setLoadError(err.message)
    );
  }, [editor, name]);

  const title = editor.isNew && !editor.conflict ? `New ${words.noun}` : editor.name;
  useEffect(() => {
    if (ready) document.title = `${title} · Quest`;
  }, [ready, title]);

  const { isDirty } = editor;
  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const canSave = isDirty && !editor.busy && !editor.conflict;
  const save = async () => {
    if (!editor.isDirty) return;
    if (await editor.save()) window.history.replaceState(null, '', notePath(kind, editor.name));
  };

  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        // This points out an empty field, as the button does.
        if (!deleting) form.current?.requestSubmit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleting]);

  const remove = async () => {
    if (await editor.delete()) {
      editor.discard();
      window.location.replace(sectionPath(kind));
    } else {
      setDeleting(false);
    }
  };

  const status = editor.busy ? 'Saving…' : isDirty ? 'Unsaved changes' : editor.isNew ? '' : 'Saved';

  return (
    <main className="flex-1 min-h-0 overflow-y-auto bg-primary select-text">
      <div className="min-h-full max-w-[720px] mx-auto px-4 py-6 sm:py-10 flex flex-col">
        <a href={sectionPath(kind)} className="self-start text-xs text-muted hover:text-main">
          ← {words.plural}
        </a>
        {loadError && (
          <p role="alert" className="mt-4 mb-0 text-[14px] leading-[1.6] text-body wrap-anywhere">
            {loadError}
          </p>
        )}
        {ready && (
          <form
            ref={form}
            className="mt-3 flex-1 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="m-0 min-w-0 flex-1 basis-[200px] font-serif text-[24px] leading-[1.3] font-semibold tracking-[-0.01em] text-main wrap-anywhere">
                {title}
              </h1>
              <div className="ml-auto flex items-center gap-3">
                <span className="text-xs text-muted" role="status">
                  {status}
                </span>
                {!editor.isNew && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={editor.busy || editor.conflict !== null}
                    onClick={() => setDeleting(true)}
                  >
                    Delete…
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={!canSave}>
                  Save
                </button>
              </div>
            </div>

            {editor.error && (
              <p role="alert" className="m-0 text-[13px] leading-[1.6] text-status-error wrap-anywhere">
                {editor.error}
              </p>
            )}
            {editor.conflict && (
              <div
                role="alert"
                className="px-3 py-2 bg-status-warn/10 border border-status-warn/30 rounded-[2px] flex flex-wrap items-center gap-2 text-xs leading-[1.6]"
              >
                <span className="basis-[280px] flex-1 text-status-warn font-medium">
                  {editor.conflict.current
                    ? `This ${words.noun} changed on disk after you opened it. Your edits won’t be saved until you choose a version.`
                    : `This ${words.noun} was deleted on disk. If you keep your edits, saving adds it again.`}
                </span>
                {editor.conflict.current ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => editor.reloadFromDisk()}
                  >
                    Reload from Disk
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      editor.discard();
                      window.location.replace(sectionPath(kind));
                    }}
                  >
                    Discard Edits
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => editor.keepLocalEdits()}
                >
                  Keep Local Edits
                </button>
              </div>
            )}

            {editor.isNew && (
              <label className="flex flex-col gap-1">
                <span className="field-label">Name</span>
                <input
                  type="text"
                  required
                  autoFocus
                  spellCheck={false}
                  className="input-field"
                  value={editor.name}
                  onChange={(event) => (editor.name = event.target.value)}
                />
                <span className="text-[11px] leading-[1.5] text-dim">
                  This becomes the file name, so it can’t be changed here later.
                </span>
              </label>
            )}
            <label className="flex flex-col gap-1">
              <span className="field-label">Description</span>
              <input
                type="text"
                required
                className="input-field"
                placeholder={words.descriptionHint}
                value={editor.description}
                onChange={(event) => (editor.description = event.target.value)}
              />
            </label>

            <div className="flex-1 flex flex-col">
              <div className="editorial-tab-group self-start mb-2" role="group" aria-label="Text">
                {[false, true].map((preview) => (
                  <button
                    key={String(preview)}
                    type="button"
                    aria-pressed={previewing === preview}
                    className={`editorial-tab cursor-pointer ${previewing === preview ? 'is-active' : ''}`}
                    onClick={() => setPreviewing(preview)}
                  >
                    {preview ? 'Preview' : 'Write'}
                  </button>
                ))}
              </div>
              {previewing ? (
                <Preview text={editor.text} />
              ) : (
                <textarea
                  aria-label="Text in Markdown"
                  className="input-field flex-1 min-h-[360px] font-mono text-[13px] leading-[1.6]"
                  value={editor.text}
                  onChange={(event) => (editor.text = event.target.value)}
                />
              )}
            </div>
          </form>
        )}
      </div>
      {deleting && (
        <DeleteNoteDialog
          name={editor.name}
          recovery={words.recovery}
          loadUses={kind === 'styles' ? () => api.uses(editor.name) : undefined}
          onDelete={remove}
          onClose={() => setDeleting(false)}
        />
      )}
    </main>
  );
});

export default NotePage;
