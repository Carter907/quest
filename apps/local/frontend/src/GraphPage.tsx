import { useEffect, useState } from 'react';
import { configure } from 'mobx';
import { observer } from 'mobx-react-lite';
import EssayDictation from '@qst/ui/components/practice/EssayDictation';
import Viewer from '@qst/ui/components/viewer/Viewer';
import { addBasePath, buildRouteUrl } from '@qst/ui/stores/viewer/router';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { dictation } from './dictation';
import { GraphBackend } from './graphBackend';
import { watchGraph } from './liveUpdates';
import ModeSwitch from './ModeSwitch';
import { graphPath, studioPath } from './routes';
import ShareButton from './ShareButton';
import { useMarkOpened } from './useMarkOpened';

configure({ enforceActions: 'never' });

export interface GraphPageProps {
  /** The ID of the library that holds the graph. */
  library: string;
  name: string;
}

function openGraph(library: string, name: string) {
  const backend = new GraphBackend(library, name, (message) => store.notices.error(message));
  const store = new ViewerStore(backend, backend, {
    basePath: graphPath(name),
    libraryUrl: '/',
    progressOutsideBrowser: true
  });
  return { backend, store };
}

const EditSwitch = observer(function EditSwitch({ name, store }: { name: string; store: ViewerStore }) {
  const url = addBasePath(buildRouteUrl(store.currentRoute), studioPath(name));
  return (
    <>
      <ModeSwitch mode="read" otherUrl={url} />
      <span className="hidden @min-[640px]:block w-px h-4 bg-border mx-1" aria-hidden="true" />
    </>
  );
});

/** Reads, practices and follows one graph. */
export default function GraphPage({ library, name }: GraphPageProps) {
  const [{ backend, store }] = useState(() => openGraph(library, name));
  useMarkOpened(library, name);
  useEffect(
    () =>
      watchGraph(backend.changesUrl, async (now, before) => {
        await store.init(); // the page may still be opening
        if (now.images !== before.images) backend.imageVersion = now.images;
        await store.refresh();
      }),
    [backend, store]
  );
  return (
    <Viewer
      store={store}
      modeSwitch={
        <>
          <ShareButton library={library} name={name} />
          <EditSwitch name={name} store={store} />
        </>
      }
      renderEssayDictationSlot={(props) => <EssayDictation client={dictation} {...props} />}
    />
  );
}
