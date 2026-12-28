import { useEffect, useState } from 'react';
import { loadLibrary, type GraphSummary, type Library } from './api';
import { graphPath } from './routes';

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

  return (
    <li className="py-5 border-b border-border">
      <h2 className="m-0 font-serif text-[19px] leading-[1.35] font-semibold text-main">
        {graph.problem ? (
          graph.title
        ) : (
          <a href={graphPath(graph.name)} className="text-main no-underline hover:text-accent">
            {graph.title}
          </a>
        )}
      </h2>
      {graph.problem ? (
        <p className="mt-1.5 mb-0 text-[13px] leading-[1.6] text-status-error wrap-anywhere">
          Can't open this graph: {graph.problem}
        </p>
      ) : (
        <>
          {graph.description && (
            <p className="mt-1.5 mb-0 font-serif text-[15px] leading-[1.6] text-body">
              {graph.description}
            </p>
          )}
          <p className="mt-2 mb-0 text-xs leading-[1.6] text-muted">{counts.join(' · ')}</p>
        </>
      )}
    </li>
  );
}

/** Every graph in the library. */
export default function LibraryPage() {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => {
      if (document.hidden) return;
      loadLibrary().then(
        (latest) => {
          setLibrary(latest);
          setError('');
        },
        (err: Error) => setError(err.message)
      );
    };
    load();
    // Graphs may have changed while the reader was in another tab or window.
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, []);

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
        {library &&
          (library.graphs.length > 0 ? (
            <ul className="mt-6 mb-0 p-0 list-none border-t border-border">
              {library.graphs.map((graph) => (
                <GraphEntry key={graph.name} graph={graph} />
              ))}
            </ul>
          ) : (
            <p className="mt-4 mb-0 text-[14px] leading-[1.6] text-body">
              This folder has no graphs. A graph is a folder with a manifest.yaml.
            </p>
          ))}
      </div>
    </main>
  );
}
