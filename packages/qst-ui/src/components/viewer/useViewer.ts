import { useQstStore } from '../../backend';
import type { ViewerStore } from '../../stores/viewer/viewerStore';

/** The store of the viewer that this component is in. */
export function useViewer(): ViewerStore {
  return useQstStore<ViewerStore>();
}
