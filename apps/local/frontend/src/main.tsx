import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadLibrary } from './api';
import LibraryPage from './LibraryPage';
import { graphPath, parseGraphPath, studioPath, type GraphRoute } from './routes';
import './style.css';

// Load only what the page needs, because the viewer and the editors are large.
const GraphPage = lazy(() => import('./GraphPage'));
const StudioPage = lazy(() => import('./StudioPage'));

/** Shows one graph from the library that is open now, and keeps to that library if another is opened later. */
function GraphRoutePage({ route }: { route: GraphRoute }) {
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
  const Page = route.studio ? StudioPage : GraphPage;
  return (
    <Suspense>
      <Page library={library} name={route.name} />
    </Suspense>
  );
}

// Moving between the library and a graph loads a new page, so this only needs to run once.
const route = parseGraphPath(window.location.pathname);
if (route) {
  // One graph can be written in several ways, such as with & or %26. Both pages expect this one.
  const { search } = window.location;
  const base = route.studio ? studioPath(route.name) : graphPath(route.name);
  window.history.replaceState(null, '', base + route.rest + search);
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>{route ? <GraphRoutePage route={route} /> : <LibraryPage />}</StrictMode>
);
