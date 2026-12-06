<script lang="ts">
  import { untrack } from 'svelte';
  import { studio } from '../../state.svelte';
  import type { quizzes } from '../../data/models';
  import {
    buildQuizTree,
    filterStandaloneQuizzes,
    getAncestorFolderPaths,
    getQuizStats,
    type QuizFolderNode
  } from '../../stores/quizTree';

  const EXPANDED_STORAGE_PREFIX = 'qst_web_quiz_expanded_folders::';

  let searchQuery = $state<string>('');
  let expandedFolders = $state<Record<string, boolean>>({});
  let loadedStorageDir = $state<string>('');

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
        const paths = Object.keys(map).filter(k => map[k]);
        window.localStorage.setItem(storageKeyFor(dir), JSON.stringify(paths));
      }
    } catch {
      // ignore storage errors
    }
  }

  // Reload persisted expanded folders when switching workspaces.
  $effect(() => {
    const dir = studio.storageNamespace;
    if (dir !== loadedStorageDir) {
      loadedStorageDir = dir;
      expandedFolders = loadExpandedFromStorage(dir);
    }
  });

  // Auto-expand ancestor folders whenever the selected quiz changes.
  $effect(() => {
    const selectedId = studio.selectedQuizId;
    const list = studio.standaloneQuizzes;
    const dir = studio.storageNamespace;
    if (!selectedId || list.length === 0) return;

    const selected = list.find(q => q.id === selectedId);
    if (!selected?.folder_path) return;

    const ancestors = getAncestorFolderPaths(selected.folder_path);
    if (ancestors.length === 0) return;

    const current = untrack(() => expandedFolders);
    const needsUpdate = ancestors.some(path => !current[path]);
    if (needsUpdate) {
      const next = { ...current };
      for (const path of ancestors) {
        next[path] = true;
      }
      expandedFolders = next;
      saveExpandedToStorage(dir, next);
    }
  });

  function toggleFolder(path: string) {
    if (searchQuery.trim().length > 0) return;
    const next = { ...expandedFolders };
    if (next[path]) {
      delete next[path];
    } else {
      next[path] = true;
    }
    expandedFolders = next;
    saveExpandedToStorage(studio.storageNamespace, next);
  }

  function toggleAllFolders(allPaths: string[], allExpanded: boolean) {
    if (allExpanded) {
      expandedFolders = {};
      saveExpandedToStorage(studio.storageNamespace, {});
    } else {
      const next: Record<string, boolean> = {};
      for (const p of allPaths) {
        next[p] = true;
      }
      expandedFolders = next;
      saveExpandedToStorage(studio.storageNamespace, next);
    }
  }

  let isSearching = $derived(searchQuery.trim().length > 0);
  let fullTree = $derived(buildQuizTree(studio.standaloneQuizzes, studio.quizHistory));
  let filteredQuizzes = $derived(filterStandaloneQuizzes(studio.standaloneQuizzes, searchQuery));
  let visibleTree = $derived(
    isSearching ? buildQuizTree(filteredQuizzes, studio.quizHistory) : fullTree
  );
  let hasFolders = $derived(fullTree.allFolderPaths.length > 0);
  let allFoldersExpanded = $derived(
    hasFolders && fullTree.allFolderPaths.every(path => Boolean(expandedFolders[path]))
  );
</script>

{#snippet renderBranch(
  folders: QuizFolderNode[],
  quizList: quizzes.StandaloneQuizSummaryDTO[],
  depth: number
)}
  {#each folders as folder (folder.path)}
    {@const expanded = isSearching || Boolean(expandedFolders[folder.path])}
    <button
      type="button"
      class="folder-row {expanded ? 'expanded' : ''}"
      style="--depth: {depth}"
      onclick={() => toggleFolder(folder.path)}
      aria-expanded={expanded}
      title={folder.path}
    >
      <div class="folder-row-left">
        <span class="folder-chevron" aria-hidden="true">{expanded ? '▾' : '▸'}</span>
        <span class="folder-row-name">{folder.name}</span>
      </div>
      <div class="quiz-row-badges">
        {#if folder.attemptedCount > 0}
          <span
            class="quiz-stat-pill {folder.masteredCount === folder.itemCount && folder.itemCount > 0 ? 'mastered' : ''}"
            title="{folder.masteredCount}/{folder.itemCount} mastered"
          >
            {folder.masteredCount}/{folder.itemCount}
          </span>
        {/if}
        <span
          class="folder-count-pill"
          title="{folder.quizCount} quiz{folder.quizCount === 1 ? '' : 'zes'} • {folder.itemCount} questions"
        >
          {folder.quizCount}
        </span>
      </div>
    </button>

    {#if expanded}
      {@render renderBranch(folder.folders, folder.quizzes, depth + 1)}
    {/if}
  {/each}

  {#each quizList as qSummary (qSummary.id)}
    {@const stats = getQuizStats(qSummary, studio.quizHistory)}
    <button
      type="button"
      class="quiz-row {qSummary.id === studio.selectedQuizId ? 'selected' : ''}"
      style="--depth: {depth}"
      onclick={() => studio.selectStandaloneQuiz(qSummary.id)}
      title={qSummary.description || qSummary.title}
    >
      <span class="quiz-row-title">{qSummary.title}</span>
      <div class="quiz-row-badges">
        {#if stats.attempted > 0}
          <span
            class="quiz-stat-pill {stats.correct === qSummary.item_count && qSummary.item_count > 0 ? 'mastered' : ''}"
            title="{stats.correct}/{qSummary.item_count} mastered"
          >
            {stats.correct}/{qSummary.item_count}
          </span>
        {/if}
        <span class="quiz-count-pill">{qSummary.item_count}q</span>
      </div>
    </button>
  {/each}
{/snippet}

{#if studio.graph}
  <aside class="quiz-sidebar-pane">
    <div class="pane-header">
      <div class="pane-header-top">
        <span class="pane-title">Quizzes ({filteredQuizzes.length})</span>
        <div class="pane-header-actions">
          {#if hasFolders && !isSearching}
            <button
              type="button"
              class="btn-text-sm"
              onclick={() => toggleAllFolders(fullTree.allFolderPaths, allFoldersExpanded)}
              title={allFoldersExpanded ? 'Collapse all folders' : 'Expand all folders'}
            >
              {allFoldersExpanded ? 'Collapse' : 'Expand'}
            </button>
          {/if}
          <button
            type="button"
            class="btn-text-sm"
            onclick={() => studio.reloadStandaloneQuizzes()}
            title="Reload standalone quizzes from quizzes/"
          >
            Reload
          </button>
          <button
            type="button"
            class="btn-text-sm"
            onclick={() => studio.quizSidebarOpen = false}
            title="Hide Quizzes Sidebar (Ctrl+B)"
          >
            Hide
          </button>
        </div>
      </div>

      <input
        type="text"
        bind:value={searchQuery}
        placeholder="Filter quizzes, folders, or tags..."
        class="quiz-search-input"
      />
    </div>

    <div class="quiz-list">
      {#if filteredQuizzes.length === 0}
        <div class="sidebar-empty">
          {studio.standaloneQuizzes.length === 0
            ? 'No YAML files in quizzes/'
            : 'No quizzes match your filter.'}
        </div>
      {:else}
        {@render renderBranch(visibleTree.folders, visibleTree.quizzes, 0)}
      {/if}
    </div>
  </aside>
{/if}

<style>
  .quiz-sidebar-pane {
    background: var(--bg-surface);
    border-right: 1px solid var(--border-color);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .pane-header {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border-color);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .pane-header-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .pane-header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .pane-title {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-dim);
  }
  .btn-text-sm {
    background: none;
    border: none;
    color: var(--text-dim);
    font-size: 10px;
    cursor: pointer;
    padding: 1px 4px;
    border-radius: 2px;
  }
  .btn-text-sm:hover {
    color: var(--text-main);
  }
  .quiz-search-input {
    width: 100%;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 4px 7px;
    font-size: 11px;
    color: var(--text-main);
  }
  .quiz-search-input:focus {
    outline: none;
    border-color: var(--border-focus);
  }
  .quiz-list {
    flex: 1;
    overflow-y: auto;
    padding: 4px;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  .sidebar-empty {
    padding: 20px 10px;
    text-align: center;
    font-size: 11px;
    color: var(--text-dim);
  }
  .folder-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    width: 100%;
    text-align: left;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    padding: 5px 8px 5px calc(6px + var(--depth, 0) * 12px);
    cursor: pointer;
    transition: background 0.08s ease;
    color: inherit;
  }
  .folder-row:hover {
    background: var(--bg-card-hover);
  }
  .folder-row-left {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }
  .folder-chevron {
    font-size: 9px;
    width: 10px;
    text-align: center;
    color: var(--text-dim);
    flex-shrink: 0;
  }
  .folder-row-name {
    font-size: 11px;
    font-weight: 600;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .folder-row:hover .folder-row-name,
  .folder-row.expanded .folder-row-name {
    color: var(--text-main);
  }
  .folder-count-pill {
    font-size: 9px;
    color: var(--text-dim);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    padding: 0 4px;
    border-radius: 2px;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    line-height: 1.4;
  }
  .quiz-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    width: 100%;
    text-align: left;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 4px;
    padding: 6px 8px 6px calc(8px + var(--depth, 0) * 12px);
    cursor: pointer;
    transition: background 0.08s ease;
    color: inherit;
  }
  .quiz-row:hover {
    background: var(--bg-card-hover);
  }
  .quiz-row.selected {
    background: var(--selection-bg);
    border-color: var(--border-color);
  }
  .quiz-row-title {
    font-size: 11px;
    font-weight: 500;
    color: var(--text-main);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .quiz-row.selected .quiz-row-title {
    font-weight: 600;
    color: var(--accent-white);
  }
  .quiz-row-badges {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
  .quiz-stat-pill {
    font-size: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    color: var(--text-dim);
    padding: 0 4px;
    border-radius: 2px;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    line-height: 1.4;
  }
  .quiz-stat-pill.mastered {
    color: #3fb950;
    border-color: rgba(63, 185, 80, 0.35);
  }
  .quiz-count-pill {
    font-size: 9px;
    color: var(--text-dim);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
</style>
