import { readStorage, removeStorage, writeStorage } from '@qst/ui/storage';

const LAST_GUIDES_KEY = 'qst_last_guides';

/** Graphs served from one address share storage, so guides are saved under their graph's title. */
function readLastGuides(): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(readStorage(LAST_GUIDES_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  } catch {
    return {};
  }
}

export function loadLastGuide(graphTitle: string): string {
  const id = readLastGuides()[graphTitle];
  return typeof id === 'string' ? id : '';
}

export function saveLastGuide(graphTitle: string, guideId: string): void {
  writeStorage(
    LAST_GUIDES_KEY,
    JSON.stringify({ ...readLastGuides(), [graphTitle]: guideId })
  );
}

export function clearLastGuides(): void {
  removeStorage(LAST_GUIDES_KEY);
}
