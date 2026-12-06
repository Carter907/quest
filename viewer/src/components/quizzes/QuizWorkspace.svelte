<script lang="ts">
  import { studio } from '../../state.svelte';
  import QuizSidebar from './QuizSidebar.svelte';
  import QuizRunner from './QuizRunner.svelte';
</script>

<div
  class="quiz-workspace-stage {studio.isCompactViewport ? 'is-compact' : ''} {studio.quizSidebarOpen ? 'has-left' : 'no-left'}"
>
  {#if studio.isCompactViewport && studio.quizSidebarOpen}
    <button
      type="button"
      class="drawer-backdrop"
      aria-label="Close quiz list"
      onclick={() => (studio.quizSidebarOpen = false)}
    ></button>
  {/if}

  {#if studio.quizSidebarOpen}
    <div class="quiz-sidebar-slot {studio.isCompactViewport ? 'is-drawer' : ''}">
      <QuizSidebar />
    </div>
  {/if}

  <QuizRunner />
</div>

<style>
  .quiz-workspace-stage {
    flex: 1;
    display: grid;
    overflow: hidden;
    position: relative;
  }
  .quiz-workspace-stage:not(.is-compact).has-left {
    grid-template-columns: 260px 1fr;
  }
  .quiz-workspace-stage:not(.is-compact).no-left,
  .quiz-workspace-stage.is-compact {
    grid-template-columns: 1fr;
  }
  .quiz-sidebar-slot {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-height: 0;
  }
  .quiz-sidebar-slot > :global(*) {
    flex: 1;
    min-height: 0;
  }
  .quiz-sidebar-slot.is-drawer {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(290px, 85vw);
    z-index: 40;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.75);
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
</style>
