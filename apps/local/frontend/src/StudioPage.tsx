import { useEffect, useState } from 'react';
import { configure } from 'mobx';
import { observer } from 'mobx-react-lite';
import TopBar from '@qst/ui/components/layout/TopBar';
import Studio from '@qst/editor/components/Studio';
import { StudioStore } from '@qst/editor/stores/studioStore';
import { graphPath } from './routes';
import { ServerClient } from './studioClient';

configure({ enforceActions: 'never' });

const LINK = 'text-muted no-underline hover:text-main hover:underline underline-offset-[3px]';

/** Edits one graph. */
const StudioPage = observer(function StudioPage({ name }: { name: string }) {
  const [store] = useState(() => new StudioStore(new ServerClient(name)));
  const title = store.graph?.title;

  useEffect(() => {
    void store.init(name);
  }, [store, name]);

  useEffect(() => {
    if (title) document.title = `${title} · Studio`;
  }, [title]);

  const links = (
    <nav className="flex items-center gap-1.5 px-2 text-xs whitespace-nowrap" aria-label="Graph">
      <a href="/" className={LINK}>
        All graphs
      </a>
      <span className="text-dim" aria-hidden="true">
        /
      </span>
      <a
        href={graphPath(name)}
        className={`${LINK} font-semibold max-w-[130px] lg:max-w-[200px] overflow-hidden text-ellipsis`}
        title="Read this graph"
      >
        {title ?? name}
      </a>
    </nav>
  );

  return (
    <Studio
      store={store}
      topBar={
        <TopBar
          leftMenuSlot={links}
          showEmptyTabs
          rightPaneToggleLabel="Inspector"
          rightPaneToggleTitle="Toggle Right Inspector & Authoring Panel"
        />
      }
      start={
        <div className="flex-1 flex justify-center items-center p-5">
          <p role="status" className="m-0 max-w-[480px] text-[14px] leading-[1.6] text-body">
            {store.statusMessage}
          </p>
        </div>
      }
    />
  );
});

export default StudioPage;
