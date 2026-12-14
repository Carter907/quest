import { Fragment, useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import type { quizzes } from '../../../wailsjs/go/models';
import {
  buildQuizTree,
  filterStandaloneQuizzes,
  getAncestorFolderPaths,
  getQuizStats,
  type QuizFolderNode
} from '../../stores/quizTree';

const EXPANDED_STORAGE_PREFIX = 'qst_web_quiz_expanded_folders::';

function storageKeyFor(dir: string): string {
  return `${EXPANDED_STORAGE_PREFIX}${dir}`;
}

function loadExpandedFromStorage(dir: string): Record<string, boolean> {
  if (!dir) return {};
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(storageKeyFor(dir));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const map: Record<string, boolean> = {};
          for (const p of parsed) {
            if (typeof p === 'string' && p.length > 0) {
              map[p] = true;
            }
          }
          return map;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function saveExpandedToStorage(dir: string, map: Record<string, boolean>) {
  if (!dir) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const paths = Object.keys(map).filter((k) => map[k]);
      window.localStorage.setItem(storageKeyFor(dir), JSON.stringify(paths));
    }
  } catch {
    // ignore storage errors
  }
}

const QuizSidebar = observer(function QuizSidebar() {
  const storageDir = studio.graphDir;
  const selectedQuizId = studio.selectedQuizId;
  const standaloneQuizzes = studio.standaloneQuizzes;

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>(() =>
    loadExpandedFromStorage(storageDir)
  );

  // Reload persisted expanded folders when switching workspaces
  useEffect(() => {
    setExpandedFolders(loadExpandedFromStorage(storageDir));
  }, [storageDir]);

  // Auto-expand ancestor folders whenever the selected quiz changes
  useEffect(() => {
    if (!selectedQuizId || standaloneQuizzes.length === 0) return;
    const selected = standaloneQuizzes.find((q) => q.id === selectedQuizId);
    if (!selected?.folder_path) return;

    const ancestors = getAncestorFolderPaths(selected.folder_path);
    if (ancestors.length === 0) return;

    setExpandedFolders((current) => {
      const needsUpdate = ancestors.some((p) => !current[p]);
      if (!needsUpdate) return current;
      const next = { ...current };
      for (const p of ancestors) {
        next[p] = true;
      }
      saveExpandedToStorage(storageDir, next);
      return next;
    });
  }, [selectedQuizId, standaloneQuizzes, storageDir]);

  if (!studio.graph) return null;

  const isSearching = searchQuery.trim().length > 0;
  const fullTree = buildQuizTree(standaloneQuizzes, studio.quizHistory);
  const filteredQuizzes = filterStandaloneQuizzes(standaloneQuizzes, searchQuery);
  const visibleTree = isSearching ? buildQuizTree(filteredQuizzes, studio.quizHistory) : fullTree;
  const hasFolders = fullTree.allFolderPaths.length > 0;
  const allFoldersExpanded =
    hasFolders && fullTree.allFolderPaths.every((path) => Boolean(expandedFolders[path]));

  function toggleFolder(path: string) {
    if (searchQuery.trim().length > 0) return;
    setExpandedFolders((prev) => {
      const next = { ...prev };
      if (next[path]) {
        delete next[path];
      } else {
        next[path] = true;
      }
      saveExpandedToStorage(storageDir, next);
      return next;
    });
  }

  function toggleAllFolders(allPaths: string[], allExpanded: boolean) {
    if (allExpanded) {
      setExpandedFolders({});
      saveExpandedToStorage(storageDir, {});
    } else {
      const next: Record<string, boolean> = {};
      for (const p of allPaths) {
        next[p] = true;
      }
      setExpandedFolders(next);
      saveExpandedToStorage(storageDir, next);
    }
  }

  function renderBranch(
    folders: QuizFolderNode[],
    quizList: quizzes.StandaloneQuizSummaryDTO[],
    depth: number
  ) {
    return (
      <>
        {folders.map((folder) => {
          const expanded = isSearching || Boolean(expandedFolders[folder.path]);
          const folderMastered = folder.masteredCount === folder.itemCount && folder.itemCount > 0;
          return (
            <Fragment key={folder.path}>
              <button
                type="button"
                className="group flex justify-between items-center gap-1.5 w-full text-left bg-transparent border border-transparent rounded py-[5px] pr-2 cursor-pointer transition-colors duration-75 text-inherit hover:bg-card-hover"
                style={{ paddingLeft: `${6 + depth * 12}px` }}
                onClick={() => toggleFolder(folder.path)}
                aria-expanded={expanded}
                title={folder.path}
              >
                <div className="flex items-center gap-[5px] min-w-0">
                  <span className="text-[10px] w-2.5 text-center text-dim shrink-0" aria-hidden="true">
                    {expanded ? '▾' : '▸'}
                  </span>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap overflow-hidden text-ellipsis group-hover:text-main ${
                      expanded ? 'text-main' : 'text-muted'
                    }`}
                  >
                    {folder.name}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {folder.attemptedCount > 0 && (
                    <span
                      className={`text-[10px] font-mono px-1 rounded-[2px] bg-card border leading-[1.35] ${
                        folderMastered
                          ? 'text-status-success border-status-success/35'
                          : 'text-dim border-border'
                      }`}
                      title={`${folder.masteredCount}/${folder.itemCount} mastered`}
                    >
                      {folder.masteredCount}/{folder.itemCount}
                    </span>
                  )}
                  <span
                    className="text-[10px] text-dim font-mono px-1 rounded-[2px] bg-card border border-border leading-[1.35]"
                    title={`${folder.quizCount} quiz${folder.quizCount === 1 ? '' : 'zes'} • ${folder.itemCount} questions`}
                  >
                    {folder.quizCount}
                  </span>
                </div>
              </button>

              {expanded && renderBranch(folder.folders, folder.quizzes, depth + 1)}
            </Fragment>
          );
        })}

        {quizList.map((qSummary) => {
          const stats = getQuizStats(qSummary, studio.quizHistory);
          const isSelected = qSummary.id === selectedQuizId;
          const isMastered = stats.correct === qSummary.item_count && qSummary.item_count > 0;
          return (
            <button
              key={qSummary.id}
              type="button"
              className={`flex justify-between items-center gap-1.5 w-full text-left border rounded py-1.5 pr-2 cursor-pointer transition-colors duration-75 text-inherit ${
                isSelected
                  ? 'bg-selection border-accent/35'
                  : 'bg-transparent border-transparent hover:bg-card-hover'
              }`}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              onClick={() => void studio.selectStandaloneQuiz(qSummary.id)}
              title={qSummary.description || qSummary.title}
            >
              <span
                className={`text-xs whitespace-nowrap overflow-hidden text-ellipsis ${
                  isSelected ? 'font-semibold text-accent' : 'font-medium text-main'
                }`}
              >
                {qSummary.title}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {stats.attempted > 0 && (
                  <span
                    className={`text-[10px] font-mono px-1 rounded-[2px] bg-card border leading-[1.35] ${
                      isMastered
                        ? 'text-status-success border-status-success/35'
                        : 'text-dim border-border'
                    }`}
                    title={`${stats.correct}/${qSummary.item_count} mastered`}
                  >
                    {stats.correct}/{qSummary.item_count}
                  </span>
                )}
                <span className="text-[10px] text-dim font-mono">{qSummary.item_count}q</span>
              </div>
            </button>
          );
        })}
      </>
    );
  }

  return (
    <aside className="bg-surface border-r border-border flex flex-col overflow-hidden h-full">
      <div className="px-2.5 py-2 border-b border-border flex flex-col gap-1.5">
        <div className="flex justify-between items-center">
          <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
            Quizzes ({filteredQuizzes.length})
          </span>
          <div className="flex items-center gap-1">
            {hasFolders && !isSearching && (
              <button
                type="button"
                className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
                onClick={() => toggleAllFolders(fullTree.allFolderPaths, allFoldersExpanded)}
                title={allFoldersExpanded ? 'Collapse all folders' : 'Expand all folders'}
              >
                {allFoldersExpanded ? 'Collapse' : 'Expand'}
              </button>
            )}
            <button
              type="button"
              className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
              onClick={() => void studio.reloadStandaloneQuizzes()}
              title="Reload standalone quizzes from quizzes/"
            >
              Reload
            </button>
            <button
              type="button"
              className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
              onClick={() => {
                studio.quizSidebarOpen = false;
              }}
              title="Hide Quizzes Sidebar (Ctrl+B)"
            >
              Hide
            </button>
          </div>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filter quizzes, folders, or tags..."
          className="w-full bg-card border border-border rounded px-2 py-1.5 text-xs text-main focus:outline-none focus:border-accent"
        />
      </div>

      <div className="flex-1 overflow-y-auto p-1 flex flex-col gap-px">
        {filteredQuizzes.length === 0 ? (
          <div className="px-2.5 py-5 text-center text-xs text-dim">
            {standaloneQuizzes.length === 0
              ? 'No YAML files in quizzes/'
              : 'No quizzes match your filter.'}
          </div>
        ) : (
          renderBranch(visibleTree.folders, visibleTree.quizzes, 0)
        )}
      </div>
    </aside>
  );
});

export default QuizSidebar;
