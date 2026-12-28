import { useEffect, useState } from 'react';
import { configure } from 'mobx';
import Viewer from '@qst/ui/components/viewer/Viewer';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { GraphBackend } from './graphBackend';
import { watchGraph } from './liveUpdates';
import { graphPath } from './routes';

configure({ enforceActions: 'never' });

function openGraph(name: string) {
  const backend = new GraphBackend(name, (message) => store.notices.error(message));
  const store = new ViewerStore(backend, backend, {
    basePath: graphPath(name),
    libraryUrl: '/',
    progressOutsideBrowser: true
  });
  return { backend, store };
}

/** Reads, practices and follows one graph. */
export default function GraphPage({ name }: { name: string }) {
  const [{ backend, store }] = useState(() => openGraph(name));
  useEffect(
    () =>
      watchGraph(backend.changesUrl, async (now, before) => {
        await store.init(); // the page may still be opening
        if (now.images !== before.images) backend.imageVersion = now.images;
        await store.refresh();
      }),
    [backend, store]
  );
  return <Viewer store={store} />;
}
