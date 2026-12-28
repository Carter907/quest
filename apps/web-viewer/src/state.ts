import { configure } from 'mobx';
import { ViewerStore } from '@qst/ui/stores/viewer/viewerStore';
import { StaticWebBackend } from './backend/staticWebBackend';
import { FetchDataProvider } from './data/provider';

configure({ enforceActions: 'never' });

const provider = new FetchDataProvider('/data');

export const studio = new ViewerStore(provider, new StaticWebBackend(provider));
