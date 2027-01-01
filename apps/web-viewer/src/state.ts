import { configure } from 'mobx';
import { setPlainHtml } from '@qst/ui/markdown';
import { scopeProgress } from '@qst/ui/storage';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { StaticWebBackend } from './backend/staticWebBackend';
import { FetchDataProvider } from './data/provider';
import { folderOf, fontsBeside } from './site';

configure({ enforceActions: 'never' });

// A graph may have a whole domain, or share it with others in folders of their own.
const root = folderOf(window.location.pathname);
if (root !== '/') scopeProgress(root);

// A page whose graph isn't trusted asks for its HTML to be shown as text, with `<html data-plain-html>`.
setPlainHtml(document.documentElement.hasAttribute('data-plain-html'));

const provider = new FetchDataProvider(`${root}data`);

export const studio = new ViewerStore(
  provider,
  new StaticWebBackend(provider, root, fontsBeside(import.meta.url)),
  // A static host has no page at a guide's address, so it is kept after a `#`.
  { basePath: `${root}#`, creditQuest: true }
);
