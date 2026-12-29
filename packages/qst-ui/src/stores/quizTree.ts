import type { practice, quizzes } from '../models';
import { getQuizRecordKey } from './types';

export interface QuizStats {
  attempted: number;
  correct: number;
}

export interface QuizFolderNode {
  name: string;
  path: string;
  folders: QuizFolderNode[];
  quizzes: quizzes.StandaloneQuizSummaryDTO[];
  quizCount: number;
  itemCount: number;
  attemptedCount: number;
  masteredCount: number;
}

export interface QuizTreeResult {
  folders: QuizFolderNode[];
  quizzes: quizzes.StandaloneQuizSummaryDTO[];
  allFolderPaths: string[];
  totalQuizzes: number;
}

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
});

export function naturalCompare(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

export function normalizeFolderPath(folderPath?: string | null): string {
  if (!folderPath) return '';
  const cleaned = folderPath
    .replace(/\\/g, '/')
    .split('/')
    .map(seg => seg.trim())
    .filter(seg => seg.length > 0 && seg !== '.');
  return cleaned.join('/');
}

export function getAncestorFolderPaths(folderPath?: string | null): string[] {
  const normalized = normalizeFolderPath(folderPath);
  if (!normalized) return [];
  const parts = normalized.split('/');
  const ancestors: string[] = [];
  let current = '';
  for (const part of parts) {
    current = current ? `${current}/${part}` : part;
    ancestors.push(current);
  }
  return ancestors;
}

/** Counts saved answers to the questions the quiz has now. Answers to removed questions stay saved but don't count. */
export function getQuizStats(
  quizItem: Pick<quizzes.StandaloneQuizSummaryDTO, 'id' | 'item_count' | 'item_ids'>,
  quizHistory: Record<string, practice.QuizPracticeRecordDTO>
): QuizStats {
  let attempted = 0;
  let correct = 0;
  if (quizItem.item_ids) {
    for (const itemId of quizItem.item_ids) {
      const rec = quizHistory[getQuizRecordKey(quizItem.id, itemId)];
      if (!rec) continue;
      if (rec.attempts > 0) attempted++;
      if (rec.last_correct) correct++;
    }
    return { attempted, correct };
  }

  // Without question IDs, the best we can do is never count more answers than there are questions.
  const prefix = getQuizRecordKey(quizItem.id, '');
  for (const rec of Object.values(quizHistory)) {
    if (rec.key?.startsWith(prefix) || rec.quiz_id === quizItem.id) {
      if (rec.attempts > 0) attempted++;
      if (rec.last_correct) correct++;
    }
  }
  return {
    attempted: Math.min(attempted, quizItem.item_count),
    correct: Math.min(correct, quizItem.item_count)
  };
}

export function filterStandaloneQuizzes(
  list: quizzes.StandaloneQuizSummaryDTO[],
  query: string
): quizzes.StandaloneQuizSummaryDTO[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter(item => {
    const folder = normalizeFolderPath(item.folder_path).toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q) ||
      folder.includes(q) ||
      (item.tags || []).some(t => t.toLowerCase().includes(q))
    );
  });
}

interface MutableFolderNode {
  name: string;
  path: string;
  folderMap: Map<string, MutableFolderNode>;
  quizzes: quizzes.StandaloneQuizSummaryDTO[];
}

function compareQuizzes(
  a: quizzes.StandaloneQuizSummaryDTO,
  b: quizzes.StandaloneQuizSummaryDTO
): number {
  const byTitle = naturalCompare(a.title, b.title);
  if (byTitle !== 0) return byTitle;
  return naturalCompare(a.id, b.id);
}

function finalizeFolder(
  node: MutableFolderNode,
  quizHistory: Record<string, practice.QuizPracticeRecordDTO>,
  allFolderPaths: string[]
): QuizFolderNode {
  allFolderPaths.push(node.path);

  const childFolders = Array.from(node.folderMap.values())
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map(child => finalizeFolder(child, quizHistory, allFolderPaths));

  const sortedQuizzes = [...node.quizzes].sort(compareQuizzes);

  let quizCount = sortedQuizzes.length;
  let itemCount = 0;
  let attemptedCount = 0;
  let masteredCount = 0;

  for (const q of sortedQuizzes) {
    itemCount += q.item_count;
    const stats = getQuizStats(q, quizHistory);
    attemptedCount += stats.attempted;
    masteredCount += stats.correct;
  }

  for (const child of childFolders) {
    quizCount += child.quizCount;
    itemCount += child.itemCount;
    attemptedCount += child.attemptedCount;
    masteredCount += child.masteredCount;
  }

  return {
    name: node.name,
    path: node.path,
    folders: childFolders,
    quizzes: sortedQuizzes,
    quizCount,
    itemCount,
    attemptedCount,
    masteredCount
  };
}

export function buildQuizTree(
  list: quizzes.StandaloneQuizSummaryDTO[],
  quizHistory: Record<string, practice.QuizPracticeRecordDTO>
): QuizTreeResult {
  const rootFolders = new Map<string, MutableFolderNode>();
  const rootQuizzes: quizzes.StandaloneQuizSummaryDTO[] = [];

  for (const item of list) {
    const folderPath = normalizeFolderPath(item.folder_path);
    if (!folderPath) {
      rootQuizzes.push(item);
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
          quizzes: []
        };
        currentMap.set(segment, existing);
      }
      targetFolder = existing;
      currentMap = existing.folderMap;
    }

    if (targetFolder) {
      targetFolder.quizzes.push(item);
    }
  }

  const allFolderPaths: string[] = [];
  const folders = Array.from(rootFolders.values())
    .sort((a, b) => naturalCompare(a.name, b.name))
    .map(node => finalizeFolder(node, quizHistory, allFolderPaths));

  rootQuizzes.sort(compareQuizzes);

  return {
    folders,
    quizzes: rootQuizzes,
    allFolderPaths,
    totalQuizzes: list.length
  };
}
