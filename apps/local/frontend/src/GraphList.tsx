import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { GraphSummary } from './api';
import {
  describeDate,
  filterGraphs,
  graphDescription,
  graphLink,
  graphTitle,
  groupGraphs,
  recentGraphs
} from './libraryList';

/** A library with fewer graphs than this fits on a screen or so, and needs no filter. */
const FILTER_FROM = 10;

function describeGuides(count: number): string {
  if (count === 0) return 'No guides yet';
  return count === 1 ? '1 guide' : `${count} guides`;
}

interface GraphRowProps {
  graph: GraphSummary;
  /** What to show beside the title. */
  aside?: ReactNode;
  /** Shows only the title and what is beside it. */
  brief?: boolean;
}

function GraphRow({ graph, aside, brief }: GraphRowProps) {
  const link = graphLink(graph);
  const title = graphTitle(graph);
  const description = brief || !link ? '' : graphDescription(graph);
  return (
    <li className={`group relative border-b border-border-subtle ${brief ? 'py-1.5' : 'py-2'}`}>
      <div className="flex items-baseline gap-4">
        <h3 className="flex-1 min-w-0 m-0 font-serif text-[16px] leading-[1.4] font-semibold text-main wrap-anywhere">
          {link ? (
            // The link covers the whole row.
            <a
              href={link}
              title={description || undefined}
              className="text-main no-underline underline-offset-[3px] group-hover:underline after:absolute after:inset-0"
            >
              {title}
            </a>
          ) : (
            title
          )}
        </h3>
        {aside && <span className="shrink-0 max-w-1/2 text-right text-xs text-muted tabular-nums">{aside}</span>}
      </div>
      {!brief && graph.problem && (
        <p className="mt-1 mb-0 text-[13px] leading-[1.6] text-status-error wrap-anywhere whitespace-pre-line">
          {graph.can_edit
            ? "This graph opens only for editing, because part of it can't be read: "
            : "Can't open this graph: "}
          {graph.problem}
        </p>
      )}
      {description && (
        <p className="mt-0.5 mb-0 truncate text-[13px] leading-[1.5] text-muted">{description}</p>
      )}
    </li>
  );
}

function Rows({ graphs, showFolder }: { graphs: GraphSummary[]; showFolder?: boolean }) {
  return (
    <ul className="m-0 p-0 list-none">
      {graphs.map((graph) => {
        const details = [
          showFolder && graph.folder,
          !graph.problem && describeGuides(graph.guide_count)
        ].filter(Boolean);
        return <GraphRow key={graph.name} graph={graph} aside={details.join(' · ')} />;
      })}
    </ul>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="m-0 font-sans text-[13px] leading-[1.5] font-semibold text-muted wrap-anywhere">
      {children}
    </h2>
  );
}

const SECTION = 'mt-7 first:mt-5';
const SECTION_TOP = 'pb-1.5 border-b border-border';

/** Whether a key press belongs to something the user is writing in. */
function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export interface GraphListProps {
  graphs: GraphSummary[];
  /** True if the library is a single graph. */
  single: boolean;
  /** False while a dialog is open. */
  shortcuts: boolean;
}

/** The library's graphs: the ones used last, then all of them by folder, with a filter. */
export default function GraphList({ graphs, single, shortcuts }: GraphListProps) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const canFilter = graphs.length >= FILTER_FROM;
  const filtering = canFilter && query.trim() !== '';

  const recent = useMemo(() => recentGraphs(graphs), [graphs]);
  const sections = useMemo(() => groupGraphs(graphs), [graphs]);
  const matches = useMemo(
    () => (filtering ? filterGraphs(graphs, query) : []),
    [graphs, filtering, query]
  );

  useEffect(() => {
    if (!shortcuts || !canFilter) return;
    const focusFilter = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.defaultPrevented || isTyping(event.target)) return;
      event.preventDefault(); // or the slash ends up in the box
      input.current?.focus();
      input.current?.select();
    };
    document.addEventListener('keydown', focusFilter);
    return () => document.removeEventListener('keydown', focusFilter);
  }, [shortcuts, canFilter]);

  const onFilterKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setQuery('');
    } else if (event.key === 'Enter' && filtering) {
      const link = matches.map(graphLink).find(Boolean);
      if (link) window.location.assign(link);
    }
  };

  if (graphs.length === 0) {
    return (
      <p className="mt-4 mb-0 text-[14px] leading-[1.6] text-body">
        This folder has no graphs. A graph is a folder with a manifest.yaml.
      </p>
    );
  }
  if (single) return <Rows graphs={graphs} />;

  const loose = sections.find(({ folder }) => !folder);
  const folders = sections.filter(({ folder }) => folder);
  return (
    <div>
      {!filtering && recent.length > 0 && (
        <section key="recent" className={SECTION}>
          <div className={SECTION_TOP}>
            <Heading>Recent</Heading>
          </div>
          <ul className="m-0 p-0 list-none">
            {recent.map((graph) => (
              <GraphRow
                key={graph.name}
                graph={graph}
                brief
                aside={<time dateTime={graph.last_used}>{describeDate(graph.last_used)}</time>}
              />
            ))}
          </ul>
        </section>
      )}
      {/* The key keeps the filter in place, and focused, when the recent graphs come and go. */}
      <section key="all" className={SECTION}>
        <div className={`${SECTION_TOP} flex items-end justify-between gap-4`}>
          <Heading>All graphs</Heading>
          {canFilter && (
            <input
              ref={input}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onFilterKey}
              placeholder="Filter graphs…"
              aria-label="Filter graphs"
              aria-keyshortcuts="/"
              title="Press / to filter, and Enter to open the first match"
              className="input-field max-w-[240px]"
            />
          )}
        </div>
        {filtering ? <Rows graphs={matches} showFolder /> : loose && <Rows graphs={loose.graphs} />}
        <p
          role="status"
          className={matches.length > 0 ? 'sr-only' : 'mt-4 mb-0 text-[14px] text-body empty:hidden'}
        >
          {filtering &&
            (matches.length > 0
              ? `${matches.length} of ${graphs.length} graphs match`
              : `No graphs match “${query.trim()}”.`)}
        </p>
      </section>
      {!filtering &&
        folders.map(({ folder, graphs: inside }) => (
          <section key={`folder/${folder}`} className={SECTION}>
            <div className={SECTION_TOP}>
              <Heading>{folder}</Heading>
            </div>
            <Rows graphs={inside} />
          </section>
        ))}
    </div>
  );
}
