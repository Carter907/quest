import { useQstStore } from '@qst/ui/backend';
import type { StudioStore } from '../stores/studioStore';

/** The store of the editor that this component is in. */
export function useStudio(): StudioStore {
  return useQstStore<StudioStore>();
}
