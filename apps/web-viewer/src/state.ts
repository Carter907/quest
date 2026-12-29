import { configure } from 'mobx';
import { scopeProgress } from '@qst/ui/storage';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { StaticWebBackend } from './backend/staticWebBackend';
import { FetchDataProvider } from './data/provider';
import { folderOf, isExport } from './site';

configure({ enforceActions: 'never' });

// A published graph has a whole domain, but an exported one may share it with others.
const root = isExport ? folderOf(window.location.pathname) : '/';
if (root !== '/') scopeProgress(root);

const provider = new FetchDataProvider(`${root}data`);

export const studio = new ViewerStore(
  provider,
  new StaticWebBackend(provider, root),
  // A static host has no page at a guide's address, so an export keeps it after a `#`.
  isExport ? { basePath: `${root}#`, creditQuest: true } : {}
);
