import type { curriculum } from '../../wailsjs/go/models';
import { naturalCompare, normalizeFolderPath } from './quizTree';

export interface CurriculumFolderNode {
  name: string;
  path: string;
  folders: CurriculumFolderNode[];
  curriculums: curriculum.CurriculumSummaryDTO[];
  trackCount: number;
  completedItems: number;
  totalItems: number;
}

export interface CurriculumTreeResult {
  folders: CurriculumFolderNode[];
  curriculums: curriculum.CurriculumSummaryDTO[];
  allFolderPaths: string[];
  totalTracks: number;
}

export function filterCurriculums(
  list: curriculum.CurriculumSummaryDTO[],
  query: string
): curriculum.CurriculumSummaryDTO[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((item) => {
    const folder = normalizeFolderPath(item.folder_path).toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      (item.subtitle || '').toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      folder.includes(q) ||
      (item.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  });
}

interface MutableFolderNode {
  name: string;
  path: string;
  folderMap: Map<string, MutableFolderNode>;
  curriculums: curriculum.CurriculumSummaryDTO[];
}

function compareTracks(
  a: curriculum.CurriculumSummaryDTO,
  b: curriculum.CurriculumSummaryDTO
): number {
  const byTitle = naturalCompare(a.title, b.title);
  if (byTitle !== 0) return byTitle;
  return naturalCompare(a.id, b.id);
}

function finalizeFolder(
  node: MutableFolderNode,
  allFolderPaths: string[]
): CurriculumFolderNode {
  allFolderPaths.push(node.path);

  const childFolders = Array.from(node.folderMap.values())
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map((child) => finalizeFolder(child, allFolderPaths));

  const sortedTracks = [...node.curriculums].sort(compareTracks);

  let trackCount = sortedTracks.length;
  let completedItems = 0;
  let totalItems = 0;

  for (const t of sortedTracks) {
    completedItems += t.progress?.completed || 0;
    totalItems += t.progress?.total || 0;
  }
  for (const child of childFolders) {
    trackCount += child.trackCount;
    completedItems += child.completedItems;
    totalItems += child.totalItems;
  }

  return {
    name: node.name,
    path: node.path,
    folders: childFolders,
    curriculums: sortedTracks,
    trackCount,
    completedItems,
    totalItems
  };
}

export function buildCurriculumTree(
  list: curriculum.CurriculumSummaryDTO[]
): CurriculumTreeResult {
  const rootFolders = new Map<string, MutableFolderNode>();
  const rootTracks: curriculum.CurriculumSummaryDTO[] = [];

  for (const item of list) {
    const folderPath = normalizeFolderPath(item.folder_path);
    if (!folderPath) {
      rootTracks.push(item);
      continue;
    }

    const segments = folderPath.split('/');
    let currentMap = rootFolders;
    let currentPath = '';
    let targetFolder: MutableFolderNode | null = null;

    for (const segment of segments) {
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;
      let existing = currentMap.get(segment);
      if (!existing) {
        existing = {
          name: segment,
          path: currentPath,
          folderMap: new Map<string, MutableFolderNode>(),
          curriculums: []
        };
        currentMap.set(segment, existing);
      }
      targetFolder = existing;
      currentMap = existing.folderMap;
    }

    if (targetFolder) {
      targetFolder.curriculums.push(item);
    }
  }

  const allFolderPaths: string[] = [];
  const folders = Array.from(rootFolders.values())
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map((node) => finalizeFolder(node, allFolderPaths));

  rootTracks.sort(compareTracks);

  return {
    folders,
    curriculums: rootTracks,
    allFolderPaths,
    totalTracks: list.length
  };
}
