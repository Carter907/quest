<script lang="ts">
  import { studio } from '../../state.svelte';

  let showProgressMenu = $state(false);
  let fileInputEl = $state<HTMLInputElement | null>(null);
  let confirmReset = $state(false);

  function toggleProgressMenu() {
    showProgressMenu = !showProgressMenu;
    confirmReset = false;
  }

  function handleExport() {
    studio.exportProgressFile();
    showProgressMenu = false;
  }

  function triggerImport() {
    fileInputEl?.click();
  }

  async function handleFileSelected(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const text = await file.text();
    studio.importProgressText(text);
    showProgressMenu = false;
  }

  function handleResetClick() {
    if (!confirmReset) {
      confirmReset = true;
      return;
    }
    studio.resetAllProgress();
    confirmReset = false;
    showProgressMenu = false;
  }
</script>

<header class="app-header">
  <!-- Left Cluster: Graph Title + Progress Menu + Quick Search + Mode Switch -->
  <div class="header-left">
    <div class="progress-menu-wrapper">
      <button
        type="button"
        class="workspace-breadcrumb-btn"
        onclick={toggleProgressMenu}
        title="Graph Info & Study Progress Backup"
      >
        <svg class="ws-icon" width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M2 2.5A1.5 1.5 0 013.5 1h9A1.5 1.5 0 0114 2.5v11a.5.5 0 01-.77.42L8 10.6l-5.23 3.32A.5.5 0 012 13.5v-11z" />
        </svg>
        <span class="ws-title">{studio.graph ? studio.graph.title : 'Quest'}</span>
        <span class="ws-chevron">▾</span>
      </button>

      {#if showProgressMenu}
        <div class="progress-dropdown">
          {#if studio.graph?.description}
            <div class="dropdown-desc">{studio.graph.description}</div>
            <div class="dropdown-divider"></div>
          {/if}
          <div class="dropdown-header">Local Study Progress</div>
          <button type="button" class="dropdown-action-item" onclick={handleExport}>
            <span>Export Progress JSON...</span>
          </button>
          <button type="button" class="dropdown-action-item" onclick={triggerImport}>
            <span>Import Progress JSON...</span>
          </button>
          <button type="button" class="dropdown-action-item" onclick={() => { void studio.copyCurrentLink(); showProgressMenu = false; }}>
            <span>Copy Current Link</span>
          </button>
          <div class="dropdown-divider"></div>
          <button
            type="button"
            class="dropdown-action-item danger-item"
            onclick={handleResetClick}
          >
            <span>{confirmReset ? 'Click again to confirm reset' : 'Reset Local Progress'}</span>
          </button>
        </div>
      {/if}

      <input
        bind:this={fileInputEl}
        type="file"
        accept="application/json,.json"
        class="hidden-file-input"
        onchange={handleFileSelected}
      />
    </div>

    <button
      type="button"
      class="cmd-search-btn"
      onclick={() => (studio.showCommandPalette = true)}
      title="Search Guides & Commands (Ctrl+P)"
    >
      <svg class="search-icon" width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001c.03.04.062.078.098.115l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85a1.007 1.007 0 0 0-.115-.1zM12 6.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z" />
      </svg>
      <span class="search-label">Search</span>
      <kbd class="search-kbd">Ctrl+P</kbd>
    </button>

    {#if studio.graph}
      <div class="mode-switch-group" role="tablist" aria-label="Workspace Mode">
        <button
          type="button"
          role="tab"
          aria-selected={studio.workspaceMode === 'graph'}
          class="mode-switch-btn {studio.workspaceMode === 'graph' ? 'active' : ''}"
          onclick={() => studio.setWorkspaceMode('graph')}
          title="Knowledge Graph & Line-Anchored Practice"
        >
          Graph
        </button>
        {#if studio.standaloneQuizzes.length > 0}
          <button
            type="button"
            role="tab"
            aria-selected={studio.workspaceMode === 'quizzes'}
            class="mode-switch-btn {studio.workspaceMode === 'quizzes' ? 'active' : ''}"
            onclick={() => studio.setWorkspaceMode('quizzes')}
            title="Standalone Concept Quizzes"
          >
            Quizzes<span class="mode-count">{studio.standaloneQuizzes.length}</span>
          </button>
        {/if}
      </div>
    {/if}
  </div>

  <!-- Center: Active Guide or Quiz Indicator -->
  <div class="header-center">
    {#if studio.workspaceMode === 'quizzes'}
      {#if studio.selectedQuiz}
        <span class="center-guide-id">{studio.selectedQuiz.title}</span>
        <span class="center-sep">•</span>
        <span class="scope-pill-sm">quiz</span>
        <span class="center-sep">•</span>
        <span class="center-line-count">{studio.selectedQuiz.items.length} questions</span>
      {:else}
        <span class="center-line-count">Standalone Quizzes</span>
      {/if}
    {:else if studio.selectedGuide}
      <span class="center-guide-id">{studio.selectedGuide.id}</span>
      <span class="center-sep">•</span>
      <span class="scope-pill-sm">{studio.selectedGuide.scope}</span>
      <span class="center-sep">•</span>
      <span class="center-line-count">{studio.selectedGuide.line_count} lines</span>
    {/if}
  </div>

  <!-- Right Cluster: Zoom + Pane Toggles -->
  <div class="header-right">
    <div class="zoom-controls" title="UI Zoom Level">
      <button
        type="button"
        class="zoom-btn"
        disabled={studio.zoomLevel <= 70}
        onclick={() => studio.zoomOut()}
        title="Zoom Out (Ctrl+-)"
      >
        −
      </button>
      <button
        type="button"
        class="zoom-level-btn"
        onclick={() => studio.resetZoom()}
        title="Reset Zoom to 100% (Ctrl+0)"
      >
        {studio.zoomLevel}%
      </button>
      <button
        type="button"
        class="zoom-btn"
        disabled={studio.zoomLevel >= 200}
        onclick={() => studio.zoomIn()}
        title="Zoom In (Ctrl++)"
      >
        +
      </button>
    </div>

    {#if studio.graph && !(studio.workspaceMode === 'quizzes' && studio.quizStage === 'running')}
      <div class="header-vsep"></div>

      <div class="pane-tabs-group">
        {#if studio.workspaceMode === 'quizzes'}
          <button
            type="button"
            class="pane-tab-btn {studio.quizSidebarOpen ? 'is-open' : ''}"
            onclick={() => studio.toggleQuizSidebar()}
            title="Toggle Quiz List Sidebar (Ctrl+B)"
          >
            Quiz List
          </button>
        {:else}
          <button
            type="button"
            class="pane-tab-btn {studio.leftPaneOpen ? 'is-open' : ''}"
            onclick={() => studio.toggleLeftPane()}
            title="Toggle Guide Navigator (Ctrl+B)"
          >
            Guides
          </button>
          <button
            type="button"
            class="pane-tab-btn {studio.rightPaneOpen ? 'is-open' : ''}"
            onclick={() => studio.toggleRightPane()}
            title="Toggle Inspector & Practice Panel"
          >
            Practice
          </button>
        {/if}
      </div>
    {/if}
  </div>
</header>

<style>
  .app-header {
    height: 40px;
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    padding: 0 14px;
    gap: 12px;
    flex-shrink: 0;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .progress-menu-wrapper {
    position: relative;
  }
  .hidden-file-input {
    display: none;
  }
  .workspace-breadcrumb-btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 28px;
    padding: 0 8px;
    background: transparent;
    border: none;
    border-radius: 4px;
    color: var(--text-main);
    font-size: 12px;
    cursor: pointer;
    transition: background 0.12s ease;
  }
  .workspace-breadcrumb-btn:hover {
    background: rgba(255, 255, 255, 0.05);
  }
  .ws-icon {
    color: var(--text-muted);
    flex-shrink: 0;
  }
  .ws-title {
    font-weight: 600;
    max-width: 200px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ws-chevron {
    color: var(--text-dim);
    font-size: 9px;
  }

  .progress-dropdown {
    position: absolute;
    top: 32px;
    left: 0;
    width: 240px;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 5px;
    padding: 4px;
    box-shadow: 0 10px 24px rgba(0, 0, 0, 0.7);
    z-index: 100;
  }
  .dropdown-desc {
    font-size: 11px;
    color: var(--text-muted);
    padding: 6px 8px;
    line-height: 1.4;
  }
  .dropdown-action-item {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: none;
    border: none;
    color: var(--text-main);
    font-size: 11px;
    font-weight: 500;
    padding: 6px 8px;
    border-radius: 3px;
    cursor: pointer;
    text-align: left;
  }
  .dropdown-action-item:hover {
    background: var(--bg-card-hover);
  }
  .dropdown-action-item.danger-item {
    color: #f85149;
  }
  .dropdown-divider {
    height: 1px;
    background: var(--border-color);
    margin: 4px 0;
  }
  .dropdown-header {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-muted);
    padding: 4px 8px;
  }

  .cmd-search-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 8px;
    background: transparent;
    border: none;
    border-radius: 4px;
    color: var(--text-muted);
    font-size: 11px;
    cursor: pointer;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .cmd-search-btn:hover {
    background: rgba(255, 255, 255, 0.05);
    color: var(--text-main);
  }
  .search-icon {
    color: var(--text-dim);
  }
  .search-label {
    font-size: 11px;
  }
  .search-kbd {
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: var(--text-dim);
    font-size: 9px;
    padding: 1px 4px;
    border-radius: 3px;
    font-family: inherit;
  }

  .mode-switch-group {
    display: inline-flex;
    align-items: center;
    background: var(--bg-primary);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 2px;
    gap: 2px;
  }
  .mode-switch-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 8px;
    background: transparent;
    border: none;
    border-radius: 3px;
    color: var(--text-dim);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.1s ease;
  }
  .mode-switch-btn:hover {
    color: var(--text-main);
  }
  .mode-switch-btn.active {
    background: var(--accent-white);
    color: var(--text-dark);
    font-weight: 600;
  }
  .mode-count {
    font-size: 9px;
    font-weight: 700;
    opacity: 0.75;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  .header-center {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 12px;
    min-width: 0;
    overflow: hidden;
  }
  .center-guide-id {
    font-weight: 600;
    color: var(--text-main);
    letter-spacing: -0.1px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .center-sep {
    color: var(--border-color);
    font-size: 9px;
    flex-shrink: 0;
  }
  .scope-pill-sm {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    padding: 2px 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.06);
    color: var(--text-muted);
    border: none;
    letter-spacing: 0.4px;
    flex-shrink: 0;
  }
  .center-line-count {
    font-size: 11px;
    color: var(--text-dim);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .header-right {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 100%;
    gap: 10px;
  }

  .zoom-controls {
    display: inline-flex;
    align-items: center;
    background: transparent;
    border: none;
    gap: 1px;
  }
  .zoom-btn {
    height: 24px;
    width: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    border-radius: 4px;
    color: var(--text-muted);
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.12s ease;
    padding: 0;
  }
  .zoom-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.08);
    color: var(--text-main);
  }
  .zoom-btn:disabled {
    opacity: 0.25;
    cursor: not-allowed;
  }
  .zoom-level-btn {
    height: 24px;
    padding: 0 6px;
    background: transparent;
    border: none;
    border-radius: 4px;
    color: var(--text-muted);
    font-size: 11px;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    cursor: pointer;
    min-width: 40px;
    text-align: center;
    transition: all 0.12s ease;
  }
  .zoom-level-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    color: var(--text-main);
  }

  .header-vsep {
    width: 1px;
    height: 14px;
    background: rgba(255, 255, 255, 0.1);
  }

  .pane-tabs-group {
    display: flex;
    align-items: stretch;
    height: 100%;
    gap: 4px;
  }
  .pane-tab-btn {
    height: 100%;
    padding: 0 10px;
    background: transparent;
    border: none;
    border-bottom: 2px solid transparent;
    color: var(--text-dim);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    transition: all 0.12s ease;
    position: relative;
    top: 1px;
    white-space: nowrap;
  }
  .pane-tab-btn:hover {
    color: var(--text-main);
    background: rgba(255, 255, 255, 0.03);
  }
  .pane-tab-btn.is-open {
    color: var(--text-main);
    border-bottom-color: var(--accent-white);
  }

  @media (max-width: 960px) {
    .header-center,
    .zoom-controls,
    .header-vsep,
    .search-kbd {
      display: none;
    }
    .app-header {
      grid-template-columns: 1fr auto;
      padding: 0 10px;
      gap: 6px;
    }
    .ws-title {
      max-width: 130px;
    }
  }

  @media (max-width: 560px) {
    .search-label {
      display: none;
    }
  }
</style>
