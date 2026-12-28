import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import LibraryPage from './LibraryPage';
import { graphPath, parseGraphPath } from './routes';
import './style.css';

// The library page doesn't need the viewer, which is much larger.
const GraphPage = lazy(() => import('./GraphPage'));

// Moving between the library and a graph loads a new page, so this only needs to run once.
const route = parseGraphPath(window.location.pathname);
if (route) {
  // One graph can be written in several ways, such as with & or %26. The viewer expects this one.
  const { search } = window.location;
  window.history.replaceState(null, '', graphPath(route.name) + route.rest + search);
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    {route ? (
      <Suspense>
        <GraphPage name={route.name} />
      </Suspense>
    ) : (
      <LibraryPage />
    )}
  </StrictMode>
);
