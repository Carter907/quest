import { configure } from 'mobx';
import { scopeProgress } from '@qst/ui/storage';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { StaticWebBackend } from './backend/staticWebBackend';
import { FetchDataProvider } from './data/provider';
import { folderOf } from './site';

configure({ enforceActions: 'never' });

// A graph may have a whole domain, or share it with others in folders of their own.
const root = folderOf(window.location.pathname);
if (root !== '/') scopeProgress(root);

const provider = new FetchDataProvider(`${root}data`);

export const studio = new ViewerStore(
  provider,
  new StaticWebBackend(provider, root),
  // A static host has no page at a guide's address, so it is kept after a `#`.
  { basePath: `${root}#`, creditQuest: true }
);
