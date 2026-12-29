import { useEffect } from 'react';
import { GraphApi } from './api';

/** Saves that a graph was opened, once per page. Failing to only leaves the graph out of the recent ones. */
export function useMarkOpened(library: string, name: string) {
  useEffect(() => {
    new GraphApi(library, name).markOpened().catch(() => {});
  }, [library, name]);
}
