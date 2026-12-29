import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  createGraph,
  loadGraphs,
  loadLibrary,
  NoteApi,
  type GraphSummary,
  type Library,
  type NoteSummary
} from './api';
import FolderPicker from './FolderPicker';
import GraphList from './GraphList';
import { NOTE_KINDS } from './noteKinds';
import { notePath, sectionPath, studioPath, type NoteKind, type Section } from './routes';

const NewGraphModal = lazy(() => import('@qst/editor/components/graph/NewGraphModal'));

function NoteEntry({ kind, note }: { kind: NoteKind; note: NoteSummary }) {
  return (
    <li className="py-4 border-b border-border">
      <h2 className="m-0 font-serif text-[17px] leading-[1.35] font-semibold text-main wrap-anywhere">
        {note.problem ? (
          note.name
        ) : (
          <a href={notePath(kind, note.name)} className="text-main no-underline underline-offset-[3px] hover:underline">
            {note.name}
          </a>
        )}
      </h2>
      {note.problem ? (
        <p className="mt-1 mb-0 text-[13px] leading-[1.6] text-status-error wrap-anywhere">
          Can't open this {NOTE_KINDS[kind].noun}: {note.problem}
        </p>
      ) : (
        note.description && (
          <p className="mt-1 mb-0 text-[14px] leading-[1.6] text-body wrap-anywhere">
            {note.description}
          </p>
        )
      )}
    </li>
  );
}

const SECTIONS: { section: Section; label: string }[] = [
  { section: 'graphs', label: 'Graphs' },
  { section: 'styles', label: NOTE_KINDS.styles.plural },
  { section: 'learners', label: NOTE_KINDS.learners.plural }
];

/** What the open tab lists. */
type Entries =
  | { section: 'graphs'; graphs: GraphSummary[] }
  | { section: NoteKind; notes: NoteSummary[] };

async function loadEntries(section: Section, library: string): Promise<Entries> {
  if (section === 'graphs') return { section, graphs: await loadGraphs(library) };
  return { section, notes: await new NoteApi(section, library).list() };
}

function NoteList({ kind, notes }: { kind: NoteKind; notes: NoteSummary[] }) {
  return (
    <>
      <p className="mt-4 mb-2 text-xs leading-[1.6] text-muted">{NOTE_KINDS[kind].about}</p>
      {notes.length > 0 ? (
        <ul className="m-0 p-0 list-none">
          {notes.map((note) => (
            <NoteEntry key={note.name} kind={kind} note={note} />
          ))}
        </ul>
      ) : (
        <p className="mt-4 mb-0 text-[14px] leading-[1.6] text-body">{NOTE_KINDS[kind].none}</p>
      )}
    </>
  );
}

/** The library's graphs and teaching styles, and the user's learners, with ways to add one or open another library. */
export default function LibraryPage({ section }: { section: Section }) {
  const [shown, setShown] = useState<{ library: Library; entries: Entries | null } | null>(null);
  const [dialog, setDialog] = useState<'folder' | 'graph' | null>(null);
  const [error, setError] = useState('');

  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const library = await loadLibrary();
      let entries: Entries | null = null;
      let problem = '';
      try {
        entries = await loadEntries(section, library.id);
      } catch (err) {
        problem = (err as Error).message; // the other tabs may still work
      }
      if (request !== latest.current) return;
      setShown({ library, entries });
      setError(problem);
    } catch (err) {
      if (request === latest.current) setError((err as Error).message);
    }
  }, [section]);

  useEffect(() => {
    const loadIfVisible = () => {
      if (!document.hidden) void load();
    };
    loadIfVisible();
    // Graphs may have changed while the reader was in another tab or window.
    document.addEventListener('visibilitychange', loadIfVisible);
    window.addEventListener('focus', loadIfVisible);
    return () => {
      document.removeEventListener('visibilitychange', loadIfVisible);
      window.removeEventListener('focus', loadIfVisible);
    };
  }, [load]);

  const closeDialog = useCallback(() => setDialog(null), []);
  const library = shown?.library;

  return (
    <main className="flex-1 min-h-0 overflow-y-auto bg-primary select-text">
      <div className="max-w-[760px] mx-auto px-4 py-6 sm:py-8">
        <div className="flex items-start justify-between gap-4">
          <h1 className="m-0 font-serif text-[24px] sm:text-[28px] leading-[1.25] font-semibold tracking-[-0.015em] text-main wrap-anywhere">
            {library?.name ?? 'Quest'}
          </h1>
          {library && (
            <button
              type="button"
              className="shrink-0 btn btn-secondary"
              onClick={() => setDialog('folder')}
            >
              Open Folder…
            </button>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-4 mb-0 text-[14px] leading-[1.6] text-body">
            {error}
          </p>
        )}
        {library && (
          <>
            <p className="mt-1 mb-0 font-mono text-[11px] leading-[1.6] text-dim wrap-anywhere">
              {library.path}
            </p>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-x-2 gap-y-1 border-b border-border">
              <nav className="editorial-tab-group border-b-0" aria-label="Library">
                {SECTIONS.map(({ section: target, label }) => (
                  <a
                    key={target}
                    href={sectionPath(target)}
                    aria-current={target === section ? 'page' : undefined}
                    className={`editorial-tab no-underline ${target === section ? 'is-active' : ''}`}
                  >
                    {label}
                  </a>
                ))}
              </nav>
              {section !== 'graphs' ? (
                <a href={notePath(section)} className="btn btn-ghost no-underline">
                  {NOTE_KINDS[section].newLabel}
                </a>
              ) : (
                !library.is_graph && (
                  <button type="button" className="btn btn-ghost" onClick={() => setDialog('graph')}>
                    New Graph…
                  </button>
                )
              )}
            </div>
          </>
        )}
        {shown?.entries &&
          (shown.entries.section === 'graphs' ? (
            <GraphList
              key={shown.library.id}
              graphs={shown.entries.graphs}
              single={shown.library.is_graph}
              shortcuts={dialog === null}
            />
          ) : (
            <NoteList kind={shown.entries.section} notes={shown.entries.notes} />
          ))}
      </div>
      {dialog === 'folder' && (
        <FolderPicker
          onClose={closeDialog}
          onOpened={() => {
            closeDialog();
            void load();
          }}
        />
      )}
      {dialog === 'graph' && library && (
        <Suspense>
          <NewGraphModal
            parentDir={library.path}
            onCreate={async (_parentDir, folder, settings) => {
              const created = await createGraph(library.id, folder, settings);
              if (created.saved) window.location.assign(studioPath(folder));
              return created;
            }}
            onClose={closeDialog}
          />
        </Suspense>
      )}
    </main>
  );
}
