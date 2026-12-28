import { useState } from 'react';
import { configure } from 'mobx';
import Viewer from '@qst/ui/components/viewer/Viewer';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { GraphBackend } from './graphBackend';
import { graphPath } from './routes';

configure({ enforceActions: 'never' });

function openGraph(name: string): ViewerStore {
  const backend = new GraphBackend(name, (message) => store.notices.error(message));
  const store = new ViewerStore(backend, backend, {
    basePath: graphPath(name),
    libraryUrl: '/',
    progressOutsideBrowser: true
  });
  return store;
}

/** Reads, practices and follows one graph. */
export default function GraphPage({ name }: { name: string }) {
  const [store] = useState(() => openGraph(name));
  return <Viewer store={store} />;
}
