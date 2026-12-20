import type { graph } from '../../wailsjs/go/models';
import { naturalCompare, normalizeFolderPath } from './quizTree';

export interface GuideFolderNode {
  name: string;
  path: string;
  folders: GuideFolderNode[];
  guides: graph.GuideSummaryDTO[];
  guideCount: number;
}

export interface GuideTreeResult {
  folders: GuideFolderNode[];
  guides: graph.GuideSummaryDTO[];
  allFolderPaths: string[];
  totalGuides: number;
  hasFolders: boolean;
}

interface MutableGuideFolder {
  name: string;
  path: string;
  folderMap: Map<string, MutableGuideFolder>;
  guides: graph.GuideSummaryDTO[];
}

function compareGuides(a: graph.GuideSummaryDTO, b: graph.GuideSummaryDTO): number {
  return naturalCompare(a.id, b.id);
}

function finalizeFolder(
  node: MutableGuideFolder,
  allFolderPaths: string[]
): GuideFolderNode {
  allFolderPaths.push(node.path);

  const childFolders = Array.from(node.folderMap.values())
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map((child) => finalizeFolder(child, allFolderPaths));

  const sortedGuides = [...node.guides].sort(compareGuides);

  let guideCount = sortedGuides.length;
  for (const child of childFolders) {
    guideCount += child.guideCount;
  }

  return {
    name: node.name,
    path: node.path,
    folders: childFolders,
    guides: sortedGuides,
    guideCount
  };
}

function ensureFolderPath(
  rootFolders: Map<string, MutableGuideFolder>,
  rawFolderPath: string
): MutableGuideFolder | null {
  const folderPath = normalizeFolderPath(rawFolderPath);
  if (!folderPath) return null;

  const segments = folderPath.split('/');
  let currentMap = rootFolders;
  let currentPath = '';
  let targetFolder: MutableGuideFolder | null = null;

  for (const segment of segments) {
    currentPath = currentPath ? `${currentPath}/${segment}` : segment;
    let existing = currentMap.get(segment);
    if (!existing) {
      existing = {
        name: segment,
        path: currentPath,
        folderMap: new Map<string, MutableGuideFolder>(),
        guides: []
      };
      currentMap.set(segment, existing);
    }
    targetFolder = existing;
    currentMap = existing.folderMap;
  }

  return targetFolder;
}

export function buildGuideTree(
  list: graph.GuideSummaryDTO[],
  extraFolders: readonly string[] = []
): GuideTreeResult {
  const rootFolders = new Map<string, MutableGuideFolder>();
  const rootGuides: graph.GuideSummaryDTO[] = [];

  for (const folder of extraFolders) {
    ensureFolderPath(rootFolders, folder);
  }

  for (const item of list) {
    const targetFolder = ensureFolderPath(rootFolders, item.folder_path);
    if (!targetFolder) {
      rootGuides.push(item);
      continue;
    }
    targetFolder.guides.push(item);
  }

  const allFolderPaths: string[] = [];
  const folders = Array.from(rootFolders.values())
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map((node) => finalizeFolder(node, allFolderPaths));

  rootGuides.sort(compareGuides);

  return {
    folders,
    guides: rootGuides,
    allFolderPaths,
    totalGuides: list.length,
    hasFolders: folders.length > 0
  };
}

export function formatGuideTitleFromId(id: string): string {
  const trimmed = id.trim();
  if (!trimmed) return 'Untitled Guide';
  return trimmed
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}
