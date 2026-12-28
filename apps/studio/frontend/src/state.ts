import { configure } from 'mobx';
import { StudioStore } from '@qst/editor/stores/studioStore';
import { WailsClient } from './backend/wailsClient';

configure({ enforceActions: 'never' });

export const studio = new StudioStore(new WailsClient());
