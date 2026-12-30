import { useEffect, useState, type MouseEvent } from 'react';
import { configure, reaction } from 'mobx';
import { observer } from 'mobx-react-lite';
import EssayDictation from '@qst/ui/components/practice/EssayDictation';
import TopBar from '@qst/ui/components/layout/TopBar';
import {
  addBasePath,
  buildRouteUrl,
  parseRoute,
  stripBasePath,
  syncBrowserUrl
} from '@qst/ui/stores/viewer/router';
import Studio from '@qst/editor/components/Studio';
import { StudioStore } from '@qst/editor/stores/studioStore';
import { dictation } from './dictation';
import type { GraphPageProps } from './GraphPage';
import ModeSwitch from './ModeSwitch';
import { graphPath, studioPath } from './routes';
import ShareButton from './ShareButton';
import { ServerClient } from './studioClient';
import { currentRoute, leaveEditor, openRoute } from './studioRoute';
import { useMarkOpened } from './useMarkOpened';

configure({ enforceActions: 'never' });

const LINK = 'text-muted no-underline hover:text-main hover:underline underline-offset-[3px]';

/** Edits one graph. */
const StudioPage = observer(function StudioPage({ library, name }: GraphPageProps) {
  const [store] = useState(() => new StudioStore(new ServerClient(library, name)));
  useMarkOpened(library, name);
  const [ready, setReady] = useState(false);
  const title = store.graph?.title;

  useEffect(() => {
    const open = async () => {
      const { pathname, search } = window.location;
      await store.init(name);
      if (store.graph) {
        await openRoute(store, parseRoute(stripBasePath(pathname, studioPath(name)), search));
      }
      setReady(true);
    };
    void open();
  }, [store, name]);

  // Keep the address in step, so reloading the page returns to the same place.
  useEffect(() => {
    if (!ready || !store.graph) return;
    return reaction(
      () => currentRoute(store),
      (route) => syncBrowserUrl(route, true, studioPath(name)),
      { fireImmediately: true }
    );
  }, [ready, store, name]);

  useEffect(() => {
    if (title) document.title = `${title} · Edit`;
  }, [title]);

  /** Saves edits before following a link in this tab, and asks if some can't be saved. */
  const saveFirst = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const { href } = event.currentTarget;
    void leaveEditor(store, () => window.location.assign(href));
  };

  // Narrow windows show only the switch, which leads to a page with both links.
  const links = (
    <div className="flex items-center gap-1 min-w-0">
      <nav
        className="hidden min-[761px]:flex items-center gap-1.5 px-2 text-xs whitespace-nowrap min-w-0"
        aria-label="Graph"
      >
        <a href="/" className={`${LINK} hidden min-[861px]:inline`} onClick={saveFirst}>
          All graphs
        </a>
        <span className="text-dim hidden min-[861px]:inline" aria-hidden="true">
          /
        </span>
        <a
          href={graphPath(name)}
          className={`${LINK} font-semibold max-w-[130px] lg:max-w-[200px] overflow-hidden text-ellipsis`}
          title="About this graph"
          onClick={saveFirst}
        >
          {title ?? name}
        </a>
        {store.graph && (
          <button
            type="button"
            className="h-7 w-7 flex items-center justify-center shrink-0 p-0 bg-transparent border-0 border-b border-transparent rounded-none text-muted cursor-pointer transition-all duration-130 hover:bg-tint hover:border-border-focus hover:text-main"
            title="Graph settings and tours"
            aria-label="Graph settings and tours"
            onClick={() => store.openSettingsModal()}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h10M18 18h2" />
              <circle cx="16" cy="6" r="2" />
              <circle cx="8" cy="12" r="2" />
              <circle cx="16" cy="18" r="2" />
            </svg>
          </button>
        )}
      </nav>
      {store.graph && (
        <ShareButton
          library={library}
          name={name}
          before={(open) => void store.runAfterSaving('share the graph', open)}
          onShowErrors={() => store.openHealthDrawer('issues')}
          // The bar has no room for it in narrower windows, where the reader still has it.
          className="hidden min-[1080px]:inline-flex"
          labelClassName="hidden min-[1280px]:inline"
        />
      )}
      <ModeSwitch
        mode="edit"
        otherUrl={addBasePath(buildRouteUrl(currentRoute(store)), graphPath(name))}
        onLeave={saveFirst}
      />
    </div>
  );

  return (
    // The graph opens at its first guide, so hide it until the one in the address is open.
    <div className={`h-full ${ready ? '' : 'invisible'}`}>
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
        renderEssayDictationSlot={(props) => <EssayDictation client={dictation} {...props} />}
      />
    </div>
  );
});

export default StudioPage;
