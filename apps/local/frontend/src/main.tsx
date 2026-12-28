import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import LibraryPage from './LibraryPage';
import { graphPath, parseGraphPath, studioPath } from './routes';
import './style.css';

// Load only what the page needs, because the viewer and the editors are large.
const GraphPage = lazy(() => import('./GraphPage'));
const StudioPage = lazy(() => import('./StudioPage'));

// Moving between the library and a graph loads a new page, so this only needs to run once.
const route = parseGraphPath(window.location.pathname);
if (route) {
  // One graph can be written in several ways, such as with & or %26. The viewer expects this one.
  const { search } = window.location;
  const path = route.studio ? studioPath(route.name) : graphPath(route.name) + route.rest;
  window.history.replaceState(null, '', path + search);
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    {route ? (
      <Suspense>
        {route.studio ? <StudioPage name={route.name} /> : <GraphPage name={route.name} />}
      </Suspense>
    ) : (
      <LibraryPage />
    )}
  </StrictMode>
);
