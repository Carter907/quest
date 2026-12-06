<script lang="ts">
  import { onMount } from 'svelte';
  import { studio } from './state.svelte';
  import TopBar from './components/layout/TopBar.svelte';
  import StatusBar from './components/layout/StatusBar.svelte';
  import CommandPalette from './components/layout/CommandPalette.svelte';
  import GuideSidebar from './components/guide/GuideSidebar.svelte';
  import GuideViewer from './components/guide/GuideViewer.svelte';
  import NodeInspector from './components/guide/NodeInspector.svelte';
  import QuizWorkspace from './components/quizzes/QuizWorkspace.svelte';

  onMount(() => {
    void studio.init();

    const handleResize = () => {
      studio.setViewportWidth(window.innerWidth);
    };
    const handlePopState = () => {
      void studio.handlePopState();
    };

    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('wheel', handleGlobalWheel, { passive: false });
    window.addEventListener('resize', handleResize);
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('popstate', handlePopState);
    };
  });

  function handleGlobalWheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      if (e.deltaY < 0) {
        studio.zoomIn();
      } else if (e.deltaY > 0) {
        studio.zoomOut();
      }
    }
  }

  function handleGlobalKeydown(e: KeyboardEvent) {
    const isCmd = e.metaKey || e.ctrlKey;

    if (isCmd && (e.key === '=' || e.key === '+')) {
      e.preventDefault();
      studio.zoomIn();
      return;
    }

    if (isCmd && (e.key === '-' || e.key === '_')) {
      e.preventDefault();
      studio.zoomOut();
      return;
    }

    if (isCmd && e.key === '0') {
      e.preventDefault();
      studio.resetZoom();
      return;
    }

    if (isCmd && (e.key === 'p' || e.key === 'P' || e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      studio.showCommandPalette = !studio.showCommandPalette;
      return;
    }

    if (isCmd && (e.key === 'b' || e.key === 'B')) {
      e.preventDefault();
      if (studio.workspaceMode === 'quizzes') {
        studio.toggleQuizSidebar();
      } else {
        studio.toggleLeftPane();
      }
      return;
    }

    if (e.key === 'Escape' && studio.isCompactViewport && (studio.leftPaneOpen || studio.rightPaneOpen || studio.quizSidebarOpen)) {
      studio.closeMobileDrawers();
      return;
    }

    studio.handleStudyKeydown(e);
  }
</script>

<div class="studio-container">
  <TopBar />
  <CommandPalette />

  {#if studio.loading}
    <div class="status-screen">
      <div class="status-card">
        <span class="brand-badge-lg">Quest</span>
        <h2>Loading Knowledge Graph...</h2>
        <p>Fetching graph manifest and study guides.</p>
      </div>
    </div>
  {:else if studio.loadError || !studio.graph}
    <div class="status-screen">
      <div class="status-card">
        <span class="brand-badge-lg">Quest</span>
        <h2>Unable to Load Knowledge Graph</h2>
        <p class="error-detail">{studio.loadError || 'Manifest data could not be loaded.'}</p>
        <button type="button" class="btn btn-primary" onclick={() => studio.loadBundle(true)}>
          Retry
        </button>
      </div>
    </div>
  {:else if studio.workspaceMode === 'quizzes'}
    <QuizWorkspace />
  {:else}
    <div
      class="workspace-stage {studio.isCompactViewport ? 'is-compact' : ''} {studio.leftPaneOpen ? 'has-left' : 'no-left'} {studio.rightPaneOpen ? 'has-right' : 'no-right'}"
    >
      {#if studio.isCompactViewport && (studio.leftPaneOpen || studio.rightPaneOpen)}
        <button
          type="button"
          class="drawer-backdrop"
          aria-label="Close panel"
          onclick={() => studio.closeMobileDrawers()}
        ></button>
      {/if}

      {#if studio.leftPaneOpen}
        <div class="pane-slot pane-slot-left {studio.isCompactViewport ? 'is-drawer' : ''}">
          <GuideSidebar />
        </div>
      {/if}

      <GuideViewer />

      {#if studio.rightPaneOpen}
        <div class="pane-slot pane-slot-right {studio.isCompactViewport ? 'is-drawer' : ''}">
          <NodeInspector />
        </div>
      {/if}
    </div>
  {/if}

  <StatusBar />
</div>

<style>
  .studio-container {
    display: flex;
    flex-direction: column;
    height: 100%;
    width: 100%;
    background: var(--bg-primary);
    overflow: hidden;
  }

  .workspace-stage {
    flex: 1;
    display: grid;
    overflow: hidden;
    position: relative;
  }

  .workspace-stage:not(.is-compact).has-left.has-right {
    grid-template-columns: 220px 1fr 320px;
  }
  .workspace-stage:not(.is-compact).no-left.has-right {
    grid-template-columns: 1fr 320px;
  }
  .workspace-stage:not(.is-compact).has-left.no-right {
    grid-template-columns: 220px 1fr;
  }
  .workspace-stage:not(.is-compact).no-left.no-right {
    grid-template-columns: 1fr;
  }

  .workspace-stage.is-compact {
    grid-template-columns: 1fr;
  }

  .pane-slot {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-height: 0;
  }
  .pane-slot > :global(*) {
    flex: 1;
    min-height: 0;
  }

  .pane-slot.is-drawer {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: 40;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.75);
  }
  .pane-slot-left.is-drawer {
    left: 0;
    width: min(280px, 85vw);
  }
  .pane-slot-right.is-drawer {
    right: 0;
    width: min(380px, 92vw);
  }

  .drawer-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    border: none;
    padding: 0;
    margin: 0;
    z-index: 30;
    cursor: pointer;
  }

  .status-screen {
    flex: 1;
    display: flex;
    justify-content: center;
    align-items: center;
    background: var(--bg-primary);
    padding: 20px;
  }
  .status-card {
    width: 440px;
    max-width: 100%;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 6px;
    padding: 28px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 12px;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.6);
  }
  .brand-badge-lg {
    background: var(--accent-white);
    color: var(--text-dark);
    font-weight: 800;
    font-size: 10px;
    padding: 2px 7px;
    border-radius: 3px;
    letter-spacing: 0.8px;
    text-transform: uppercase;
  }
  .status-card h2 {
    margin: 4px 0 0 0;
    font-size: 17px;
    font-weight: 600;
  }
  .status-card p {
    margin: 0;
    font-size: 12px;
    color: var(--text-dim);
    line-height: 1.5;
  }
  .error-detail {
    color: var(--color-wrong, #f85149) !important;
    word-break: break-word;
  }
</style>
