import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getDirectoryName } from '@qst/editor/stores/types';
import { loadFolder, openLibrary, type Folder } from './api';

function describe({ is_graph, graph_count }: Folder): string {
  if (is_graph) return 'A single graph';
  if (graph_count === 0) return 'No graphs yet';
  return graph_count === 1 ? '1 graph' : `${graph_count} graphs`;
}

export interface FolderPickerProps {
  onClose: () => void;
  onOpened: () => void;
}

/** Finds a folder on this computer and opens it as the library. */
export default function FolderPicker({ onClose, onOpened }: FolderPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const latest = useRef(0);
  const [folder, setFolder] = useState<Folder | null>(null);
  const [path, setPath] = useState('');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);

  const show = async (next?: string) => {
    const request = ++latest.current;
    setError('');
    try {
      const found = await loadFolder(next);
      if (request !== latest.current) return;
      setFolder(found);
      setPath(found.path);
      // The button that was pressed is gone, so keep the keyboard's place in the new list.
      list.current?.scrollTo(0, 0);
      list.current?.focus();
    } catch (err) {
      if (request === latest.current) setError((err as Error).message);
    }
  };

  useEffect(() => {
    dialog.current?.showModal();
    void show();
  }, []);

  const goToPath = (event: FormEvent) => {
    event.preventDefault();
    void show(path.trim());
  };

  const open = async () => {
    if (!folder) return;
    setOpening(true);
    setError('');
    try {
      await openLibrary(folder.path);
      onOpened();
    } catch (err) {
      setError((err as Error).message);
      setOpening(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="folder-picker-title"
      className="m-auto p-0 w-[520px] max-w-[calc(100vw-32px)] h-[560px] max-h-[88vh] bg-surface text-body border border-border rounded-[2px] shadow-[var(--shadow-popover)] backdrop:bg-scrim-strong"
      onClose={onClose}
    >
      <div className="h-full flex flex-col">
        <div className="px-4 py-3 border-b border-border bg-card shrink-0">
          <h2
            id="folder-picker-title"
            className="m-0 font-serif text-[15px] font-semibold text-main"
          >
            Open a Folder
          </h2>
          <p className="mt-0.5 mb-0 text-[11px] leading-[1.5] text-dim">
            Choose a folder that holds graphs, or a single graph.
          </p>
        </div>

        <form onSubmit={goToPath} className="flex gap-1.5 p-3 border-b border-border shrink-0">
          <button
            type="button"
            className="btn btn-secondary shrink-0"
            disabled={!folder?.parent}
            onClick={() => void show(folder?.parent)}
          >
            ↑ Up
          </button>
          <input
            type="text"
            aria-label="Folder path"
            className="input-field font-mono text-xs min-w-0 flex-1"
            value={path}
            spellCheck={false}
            onChange={(event) => setPath(event.target.value)}
          />
          <button
            type="submit"
            className="btn btn-secondary shrink-0"
            disabled={!path.trim() || path.trim() === folder?.path}
          >
            Go
          </button>
        </form>

        <ul
          ref={list}
          tabIndex={-1}
          aria-label="Folders"
          className="flex-1 min-h-0 overflow-y-auto m-0 p-1.5 list-none outline-none"
        >
          {folder?.folders.map((inner) => (
            <li key={inner.path}>
              <button
                type="button"
                className="w-full flex items-center gap-2 px-2.5 py-1.5 bg-transparent border-none text-left text-[13px] text-body cursor-pointer hover:bg-tint-hover hover:text-main"
                onClick={() => void show(inner.path)}
              >
                <span className="min-w-0 flex-1 truncate">{inner.name}</span>
                {inner.is_graph && <span className="shrink-0 text-[11px] text-accent">Graph</span>}
              </button>
            </li>
          ))}
          {folder?.folders.length === 0 && (
            <li className="px-2.5 py-1.5 text-[13px] text-dim">No folders in here.</li>
          )}
        </ul>

        {error && (
          <p
            role="alert"
            className="m-0 px-4 py-2 border-t border-border text-xs leading-[1.5] text-status-error wrap-anywhere shrink-0"
          >
            {error}
          </p>
        )}
        <div className="px-4 py-2.5 border-t border-border bg-card flex items-center gap-2 shrink-0">
          <div className="min-w-0 flex-1 text-xs leading-[1.5]" aria-live="polite">
            {folder && (
              <>
                <p className="m-0 truncate font-semibold text-main">
                  {getDirectoryName(folder.path)}
                </p>
                <p className="m-0 text-muted">{describe(folder)}</p>
              </>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!folder || opening}
            onClick={() => void open()}
          >
            Open
          </button>
        </div>
      </div>
    </dialog>
  );
}
