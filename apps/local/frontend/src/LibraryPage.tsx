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
import { NOTE_KINDS } from './noteKinds';
import { graphPath, notePath, sectionPath, studioPath, type NoteKind, type Section } from './routes';

const NewGraphModal = lazy(() => import('@qst/editor/components/graph/NewGraphModal'));

function count(total: number, noun: string, plural = `${noun}s`): string {
  return total > 0 ? `${total}\u00a0${total === 1 ? noun : plural}` : '';
}

function GraphEntry({ graph }: { graph: GraphSummary }) {
  const counts = [
    count(graph.guide_count, 'guide') || 'No guides yet',
    count(graph.question_count, 'question'),
    count(graph.quiz_count, 'quiz', 'quizzes'),
    count(graph.curriculum_count, 'curriculum')
  ].filter(Boolean);

  const link = !graph.problem
    ? graphPath(graph.name)
    : graph.can_edit
      ? studioPath(graph.name)
      : '';

  return (
    <li className="py-5 border-b border-border">
      <h2 className="m-0 font-serif text-[19px] leading-[1.35] font-semibold text-main">
        {link ? (
          <a href={link} className="text-main no-underline hover:text-accent">
            {graph.title}
          </a>
        ) : (
          graph.title
        )}
      </h2>
      {graph.problem && (
        <p className="mt-1.5 mb-0 text-[13px] leading-[1.6] text-status-error wrap-anywhere whitespace-pre-line">
          {graph.can_edit
            ? "This graph opens only for editing, because part of it can't be read: "
            : "Can't open this graph: "}
          {graph.problem}
        </p>
      )}
      {link && graph.description && (
        <p className="mt-1.5 mb-0 font-serif text-[15px] leading-[1.6] text-body">
          {graph.description}
        </p>
      )}
      {!graph.problem && (
        <p className="mt-2 mb-0 text-xs leading-[1.6] text-muted">{counts.join(' · ')}</p>
      )}
    </li>
  );
}

function NoteEntry({ kind, note }: { kind: NoteKind; note: NoteSummary }) {
  return (
    <li className="py-4 border-b border-border">
      <h2 className="m-0 font-serif text-[17px] leading-[1.35] font-semibold text-main wrap-anywhere">
        {note.problem ? (
          note.name
        ) : (
          <a href={notePath(kind, note.name)} className="text-main no-underline hover:text-accent">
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

function EntryList({ entries }: { entries: Entries }) {
  if (entries.section === 'graphs') {
    return entries.graphs.length > 0 ? (
      <ul className="m-0 p-0 list-none">
        {entries.graphs.map((graph) => (
          <GraphEntry key={graph.name} graph={graph} />
        ))}
      </ul>
    ) : (
      <p className="mt-4 mb-0 text-[14px] leading-[1.6] text-body">
        This folder has no graphs. A graph is a folder with a manifest.yaml.
      </p>
    );
  }
  const { section: kind, notes } = entries;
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
      <div className="max-w-[576px] mx-auto px-4 py-10 sm:py-16">
        <h1 className="m-0 font-serif text-[28px] sm:text-[32px] leading-[1.25] font-semibold tracking-[-0.015em] text-main wrap-anywhere">
          {library?.name ?? 'Quest'}
        </h1>
        {error && (
          <p role="alert" className="mt-4 mb-0 text-[14px] leading-[1.6] text-body">
            {error}
          </p>
        )}
        {library && (
          <>
            <p className="mt-2 mb-0 font-mono text-[11px] leading-[1.6] text-dim wrap-anywhere">
              {library.path}
            </p>
            <button
              type="button"
              className="mt-4 btn btn-secondary"
              onClick={() => setDialog('folder')}
            >
              Open Folder…
            </button>
            <div className="mt-6 flex flex-wrap items-end justify-between gap-x-2 gap-y-1 border-b border-border">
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
        {shown?.entries && <EntryList entries={shown.entries} />}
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
