import { lazy, StrictMode, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadLibrary } from './api';
import LibraryPage from './LibraryPage';
import { graphPath, parseGraphPath, parseLibraryPath, studioPath } from './routes';
import './style.css';

// Load only what the page needs, because the viewer and the editors are large.
const GraphPage = lazy(() => import('./GraphPage'));
const StudioPage = lazy(() => import('./StudioPage'));
const NotePage = lazy(() => import('./NotePage'));

/** Shows a page of the library that is open now, which keeps to that library if another is opened later. */
function InLibrary({ children }: { children: (library: string) => ReactNode }) {
  const [library, setLibrary] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    loadLibrary().then(
      ({ id }) => setLibrary(id),
      (err: Error) => setError(err.message)
    );
  }, []);

  if (error) {
    return (
      <main className="flex-1 flex flex-col justify-center items-center gap-3 p-5 text-[14px] leading-[1.6] text-body">
        <p role="alert" className="m-0 max-w-[480px]">
          {error}
        </p>
        <a href="/" className="text-muted hover:text-main">
          All graphs
        </a>
      </main>
    );
  }
  if (!library) return null;
  return <Suspense>{children(library)}</Suspense>;
}

// Moving between the library and a graph loads a new page, so this only needs to run once.
const route = parseGraphPath(window.location.pathname);
if (route) {
  // One graph can be written in several ways, such as with & or %26. Both pages expect this one.
  const { search } = window.location;
  const base = route.studio ? studioPath(route.name) : graphPath(route.name);
  window.history.replaceState(null, '', base + route.rest + search);
}

function page() {
  if (route) {
    const Page = route.studio ? StudioPage : GraphPage;
    return <InLibrary>{(library) => <Page library={library} name={route.name} />}</InLibrary>;
  }
  const shown = parseLibraryPath(window.location.pathname, window.location.search);
  if (typeof shown === 'string') return <LibraryPage section={shown} />;
  return (
    <InLibrary>
      {(library) => <NotePage library={library} kind={shown.kind} name={shown.name} />}
    </InLibrary>
  );
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>{page()}</StrictMode>
);
