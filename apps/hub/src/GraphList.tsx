import type { ReactNode } from 'react';
import { GRAPH_FOLDERS, INSTRUCTIONS, SITE } from './links';
import { count, graphAddress, groupBySubject, type Graph, type SubjectGroup } from './library';
import Link from './Link';

export type ListState = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; graphs: Graph[] };

interface GraphListProps {
  state: ListState;
  onRetry: () => void;
}

/** Every graph by subject, or why there are none to show. */
export default function GraphList({ state, onRetry }: GraphListProps) {
  const graphs = state.status === 'ready' ? state.graphs : [];
  return (
    <>
      {/* Always here, so that screen readers notice when it changes. */}
      <div role="status">
        {state.status === 'loading' && <p className="text-muted">Loading the list of graphs…</p>}
        {state.status === 'failed' && (
          <Message title="The list of graphs didn’t load">
            Check your connection, then try again. If it still doesn’t load, you can find every graph{' '}
            <Link href={GRAPH_FOLDERS} className="text-link text-main">
              on GitHub
            </Link>
            .
          </Message>
        )}
        {state.status === 'ready' && graphs.length === 0 && (
          <Message title="No graphs yet">
            The archive is open, and yours could be the first graph in it.{' '}
            <Link href={INSTRUCTIONS} className="text-link text-main">
              Read how to add one
            </Link>
            .
          </Message>
        )}
      </div>
      {state.status === 'failed' && (
        <button type="button" onClick={onRetry} className="btn btn-primary btn-lg mt-5">
          Try Again
        </button>
      )}
      {graphs.length > 0 && <Subjects graphs={graphs} />}
    </>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h2 className="font-editorial text-[22px] font-bold tracking-tight text-main">{title}</h2>
      <p className="mt-2 max-w-lg leading-relaxed">{children}</p>
    </>
  );
}

function Subjects({ graphs }: { graphs: Graph[] }) {
  const groups = groupBySubject(graphs);
  const subjects = groups.filter(({ id }) => id !== 'subject-other').length;
  return (
    <>
      {graphs.length > 1 && (
        <p className="text-muted">
          {count(graphs.length, 'graph')}
          {subjects > 0 && ` in ${count(subjects, 'subject')}`}. For a short list to start from, see the{' '}
          <a href={`${SITE}catalog`} className="text-link text-body">
            Catalog
          </a>
          .
        </p>
      )}
      {groups.length > 1 && (
        <nav aria-label="Subjects" className="mt-4.5">
          <ul className="flex flex-wrap gap-2">
            {groups.map(({ id, name }) => (
              <li key={id} className="min-w-0">
                <a
                  href={`#${encodeURIComponent(id)}`}
                  className="btn btn-secondary h-auto min-h-[30px] max-w-full py-1 whitespace-normal wrap-anywhere"
                >
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <div className={graphs.length > 1 ? 'mt-9 space-y-9' : undefined}>
        {groups.map((group) => (
          <Subject key={group.id} group={group} ruled={graphs.length > 1} />
        ))}
      </div>
    </>
  );
}

function Subject({ group: { id, name, graphs }, ruled }: { group: SubjectGroup; ruled: boolean }) {
  return (
    <section
      aria-labelledby={id}
      className={`grid gap-x-10 gap-y-6 md:grid-cols-12 ${ruled ? 'border-t border-border pt-7.5' : ''}`}
    >
      <h2
        id={id}
        dir="auto"
        className="font-editorial scroll-mt-24 text-xl font-bold tracking-tight text-main wrap-anywhere md:col-span-4"
      >
        {name}
      </h2>
      <ul className="space-y-7.5 md:col-span-8">
        {graphs.map((graph) => (
          <Entry key={graph.folder} graph={graph} />
        ))}
      </ul>
    </section>
  );
}

function Entry({ graph }: { graph: Graph }) {
  const { title, description, authors, license, guideCount, questionCount } = graph;
  return (
    <li>
      <h3 dir="auto" className="text-base font-semibold text-main wrap-anywhere">
        <Link href={graphAddress(graph)} className="text-link">
          {title}
        </Link>
      </h3>
      {description && (
        <p dir="auto" className="mt-1.5 leading-relaxed wrap-anywhere">
          {description}
        </p>
      )}
      <p className="mt-2 text-[13px] text-muted wrap-anywhere">
        {authors.length > 0 && (
          <>
            By <bdi>{authors.join(', ')}</bdi> ·{' '}
          </>
        )}
        {count(guideCount, 'guide')}
        {questionCount > 0 && ` · ${count(questionCount, 'question')}`}
        {license && ' · '}
        {license?.url ? (
          <Link href={license.url} className="text-link">
            {license.name}
          </Link>
        ) : (
          license?.name
        )}
      </p>
    </li>
  );
}
