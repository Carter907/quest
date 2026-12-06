<script lang="ts">
  import { studio } from '../../state.svelte';
  import { renderMarkdownWithLatex } from '../../markdown';
  import PracticeChoiceCard from './PracticeChoiceCard.svelte';
  import PracticeBlankCard from './PracticeBlankCard.svelte';
  import PracticeNumericalCard from './PracticeNumericalCard.svelte';
  import PracticeMathCard from './PracticeMathCard.svelte';
  import PracticeMatchingCard from './PracticeMatchingCard.svelte';
  import PracticeOrderingCard from './PracticeOrderingCard.svelte';
  import PracticeEssayCard from './PracticeEssayCard.svelte';

  function getScopeSummaryLabel(): string {
    switch (studio.practiceScope) {
      case 'guide':
        return studio.practiceAnchorGuideId ? `Guide: ${studio.practiceAnchorGuideId}` : 'Guide Practice';
      case 'subtree':
        return studio.practiceAnchorGuideId ? `Subtree: ${studio.practiceAnchorGuideId}` : 'Subtree Practice';
      case 'learning_path':
        return studio.practiceAnchorGuideId ? `Path → ${studio.practiceAnchorGuideId}` : 'Learning Path';
      case 'tour':
        return studio.practiceTourName ? `Tour: ${studio.practiceTourName}` : 'Tour Practice';
      case 'graph':
        return 'Whole Graph';
    }
  }
</script>

<div class="practice-runner">
  {#if studio.practiceStage === 'overview'}
    {@const totalItems = studio.practicePool.length}
    {@const masteredCount = studio.getPracticeMasteredCount()}
    {@const allCount = studio.getFilteredPracticeItems('all').length}
    {@const unseenCount = studio.getFilteredPracticeItems('unseen').length}
    {@const reviewCount = studio.getFilteredPracticeItems('needs_review').length}
    {@const selectedCount = studio.getFilteredPracticeItems(studio.practiceFilter).length}

    <div class="deck-header">
      <div class="deck-scope-toggle">
        <button
          type="button"
          class="scope-btn {studio.practiceScope === 'guide' ? 'active' : ''}"
          onclick={() => studio.setPracticeScope('guide')}
          title="Practice questions in the anchored guide"
        >
          Guide
        </button>
        <button
          type="button"
          class="scope-btn {studio.practiceScope === 'subtree' ? 'active' : ''}"
          onclick={() => studio.setPracticeScope('subtree')}
          title="Practice recursive sub-guides bottom-up to this guide"
        >
          Subtree
        </button>
        <button
          type="button"
          class="scope-btn {studio.practiceScope === 'learning_path' ? 'active' : ''}"
          onclick={() => studio.setPracticeScope('learning_path')}
          title="Practice upstream prerequisites in topological order to this guide"
        >
          Path
        </button>
        {#if studio.graph?.tours && studio.graph.tours.length > 0}
          <button
            type="button"
            class="scope-btn {studio.practiceScope === 'tour' ? 'active' : ''}"
            onclick={() => studio.setPracticeScope('tour')}
            title="Practice guides along a manifest tour"
          >
            Tour
          </button>
        {/if}
        <button
          type="button"
          class="scope-btn {studio.practiceScope === 'graph' ? 'active' : ''}"
          onclick={() => studio.setPracticeScope('graph')}
          title="Practice all questions across the entire knowledge graph"
        >
          Graph
        </button>
      </div>

      {#if (studio.practiceScope === 'guide' || studio.practiceScope === 'subtree' || studio.practiceScope === 'learning_path') && studio.practiceAnchorGuideId}
        <div class="deck-anchor-label" title={getScopeSummaryLabel()}>
          {getScopeSummaryLabel()}
        </div>
      {/if}

      {#if studio.practiceScope === 'tour' && studio.graph?.tours && studio.graph.tours.length > 0}
        <select
          class="tour-select"
          value={studio.practiceTourName}
          onchange={(e) => studio.selectPracticeTour(e.currentTarget.value)}
          aria-label="Select tour"
        >
          {#each studio.graph.tours as tour}
            <option value={tour.name}>{tour.name} ({tour.guides.length})</option>
          {/each}
        </select>
      {/if}

      {#if studio.graph?.scopes && studio.graph.scopes.length > 0}
        <div class="scope-filter-row" aria-label="Filter by scope level">
          <button
            type="button"
            class="scope-chip {studio.practiceFilterScopes.length === 0 ? 'active' : ''}"
            onclick={() => studio.clearPracticeScopeFilters()}
          >
            All
          </button>
          {#each studio.graph.scopes as sc}
            <button
              type="button"
              class="scope-chip {studio.practiceFilterScopes.includes(sc) ? 'active' : ''}"
              onclick={() => studio.togglePracticeScopeFilter(sc)}
              title="Toggle {sc} scope filter"
            >
              {sc}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    {#if totalItems === 0}
      <div class="empty-practice-state">
        <p>
          {studio.practiceFilterScopes.length > 0
            ? 'No questions match the selected scope filters.'
            : 'No questions found in this scope.'}
        </p>
        {#if studio.practiceFilterScopes.length > 0}
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            onclick={() => studio.clearPracticeScopeFilters()}
          >
            Clear Scope Filters
          </button>
        {/if}
      </div>
    {:else}
      <div class="overview-body">
        <div class="overview-mastery">
          <div class="mastery-labels">
            <span class="field-label">Mastery</span>
            <span class="mastery-count">{masteredCount} / {totalItems} correct</span>
          </div>
          <div class="mastery-track">
            <div
              class="mastery-fill"
              style="width: {Math.round((masteredCount / totalItems) * 100)}%"
            ></div>
          </div>
        </div>

        <div class="overview-setup">
          <div class="setup-group">
            <span class="field-label">Questions</span>
            <div class="filter-group">
              <button
                type="button"
                class="filter-pill {studio.practiceFilter === 'all' ? 'active' : ''}"
                onclick={() => studio.practiceFilter = 'all'}
              >
                All ({allCount})
              </button>
              <button
                type="button"
                class="filter-pill {studio.practiceFilter === 'unseen' ? 'active' : ''}"
                onclick={() => studio.practiceFilter = 'unseen'}
              >
                Unseen ({unseenCount})
              </button>
              <button
                type="button"
                class="filter-pill {studio.practiceFilter === 'needs_review' ? 'active' : ''}"
                onclick={() => studio.practiceFilter = 'needs_review'}
              >
                Review ({reviewCount})
              </button>
            </div>
          </div>

          <div class="setup-group">
            <span class="field-label">Order</span>
            <div class="filter-group">
              <button
                type="button"
                class="filter-pill {!studio.practiceShuffled ? 'active' : ''}"
                onclick={() => studio.practiceShuffled = false}
              >
                Sequential
              </button>
              <button
                type="button"
                class="filter-pill {studio.practiceShuffled ? 'active' : ''}"
                onclick={() => studio.practiceShuffled = true}
              >
                Shuffled
              </button>
            </div>
          </div>

          <div class="setup-group">
            <span class="field-label">Source Anchor</span>
            <div class="filter-group">
              <button
                type="button"
                class="filter-pill {studio.practiceAnchorTiming === 'after_check' ? 'active' : ''}"
                onclick={() => studio.setPracticeAnchorTiming('after_check')}
                title="Hide source line highlight until you check your answer (or click Peek Source)"
              >
                After Check
              </button>
              <button
                type="button"
                class="filter-pill {studio.practiceAnchorTiming === 'always' ? 'active' : ''}"
                onclick={() => studio.setPracticeAnchorTiming('always')}
                title="Always jump and highlight source lines when each card loads"
              >
                Always Show
              </button>
            </div>
          </div>
        </div>

        <div class="overview-start-row">
          <button
            type="button"
            class="btn btn-primary btn-block start-btn"
            disabled={selectedCount === 0}
            onclick={() => studio.startPracticeRun()}
          >
            {selectedCount === 0
              ? 'No Matching Questions'
              : `Start Practice (${selectedCount} question${selectedCount === 1 ? '' : 's'})`}
          </button>
          {#if selectedCount === 0 && studio.practiceFilter !== 'all'}
            <button
              type="button"
              class="btn-link-muted"
              onclick={() => studio.practiceFilter = 'all'}
            >
              Show all {allCount} questions
            </button>
          {/if}
        </div>
      </div>
    {/if}
  {:else if studio.practiceStage === 'running'}
    {@const card = studio.practiceDeck[studio.practiceIndex]}
    {@const total = studio.practiceDeck.length}
    {@const pct = total > 0 ? Math.round(((studio.practiceIndex + 1) / total) * 100) : 0}

    {#if card}
      {@const qType = card.type || 'multiple_choice'}
      {@const anchorHidden = studio.practiceAnchorTiming === 'after_check' && !studio.practiceChecked && !studio.practiceSourcePeeked}

      <div class="runner-slim-header">
        <div class="runner-bar-row">
          <div class="runner-bar-left">
            <span class="card-counter">Q {studio.practiceIndex + 1}/{total}</span>
            <span class="type-pill">{qType.replace(/_/g, ' ')}</span>
          </div>
          <div class="runner-bar-right">
            {#if studio.practiceSessionScore.total > 0}
              <span class="score-badge">
                {studio.practiceSessionScore.correct}/{studio.practiceSessionScore.total}
              </span>
            {/if}
            <button
              type="button"
              class="btn-exit-run"
              onclick={() => studio.exitPracticeRun()}
              title="Exit back to practice setup"
            >
              Exit
            </button>
          </div>
        </div>
        <div class="runner-progress-track">
          <div class="runner-progress-fill" style="width: {pct}%"></div>
        </div>
      </div>

      <div class="practice-card-body">
        <div class="card-meta-top">
          {#if studio.practiceScope !== 'guide' && card.guide_id}
            <span class="guide-tag" title="Source guide: {card.guide_id}">{card.guide_id}</span>
          {/if}
          {#if anchorHidden}
            <button
              type="button"
              class="source-action-btn"
              onclick={() => studio.peekPracticeSource()}
              title="Reveal anchored passage in the Guide Viewer"
            >
              Peek Source
            </button>
          {:else if card.segment || card.guide_id}
            <button
              type="button"
              class="source-action-btn is-revealed"
              onclick={() => studio.syncPracticeCardAnchor(true)}
              title="Focus anchored lines in the Guide Viewer"
            >
              {card.segment ? `Lines ${card.segment}` : 'Show Source'}
            </button>
          {/if}
        </div>

        {#if card.title}
          <h4 class="card-title">{card.title}</h4>
        {/if}
        <div class="card-prompt qst-prose">
          {@html renderMarkdownWithLatex(card.prompt)}
        </div>

        <div class="interaction-container">
          {#if qType === 'multiple_choice' || qType === 'true_false' || qType === 'multiple_answers'}
            <PracticeChoiceCard {card} {qType} answer={studio.practiceAnswer} checked={studio.practiceChecked} />
          {:else if qType === 'fill_in_the_blank'}
            <PracticeBlankCard
              {card}
              answer={studio.practiceAnswer}
              checked={studio.practiceChecked}
              result={studio.practiceResult}
              onSubmit={() => studio.submitPracticeAnswer()}
            />
          {:else if qType === 'numerical'}
            <PracticeNumericalCard
              {card}
              answer={studio.practiceAnswer}
              checked={studio.practiceChecked}
              result={studio.practiceResult}
              onSubmit={() => studio.submitPracticeAnswer()}
            />
          {:else if qType === 'math_expression'}
            <PracticeMathCard
              {card}
              answer={studio.practiceAnswer}
              checked={studio.practiceChecked}
              result={studio.practiceResult}
              onSubmit={() => studio.submitPracticeAnswer()}
            />
          {:else if qType === 'matching'}
            <PracticeMatchingCard {card} answer={studio.practiceAnswer} checked={studio.practiceChecked} />
          {:else if qType === 'ordering'}
            <PracticeOrderingCard {card} answer={studio.practiceAnswer} checked={studio.practiceChecked} result={studio.practiceResult} />
          {:else if qType === 'essay'}
            <PracticeEssayCard
              {card}
              answer={studio.practiceAnswer}
              checked={studio.practiceChecked}
              onSelfGrade={(understood) => studio.selfGradeEssay(understood)}
            />
          {/if}
        </div>

        {#if studio.practiceResult}
          <div class="result-banner {studio.practiceResult.isCorrect ? 'result-correct' : 'result-wrong'}">
            <div class="result-title">
              {studio.practiceResult.isCorrect ? 'Correct' : 'Incorrect'}
            </div>
            {#if studio.practiceResult.feedback}
              <div class="result-feedback qst-prose">
                {@html renderMarkdownWithLatex(studio.practiceResult.feedback, false)}
              </div>
            {/if}
          </div>
        {/if}

        <div class="practice-actions-row">
          {#if !studio.practiceChecked}
            {#if qType === 'essay'}
              {#if !studio.practiceAnswer.revealed}
                <div class="next-nav-group">
                  {#if studio.practiceIndex > 0}
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      onclick={() => studio.prevPracticeCard()}
                    >
                      ← Prev
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="btn btn-primary btn-sm btn-next"
                    onclick={() => studio.practiceAnswer.revealed = true}
                  >
                    Reveal Solution & Self-Grade
                  </button>
                </div>
              {/if}
            {:else}
              <div class="next-nav-group">
                {#if studio.practiceIndex > 0}
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    onclick={() => studio.prevPracticeCard()}
                  >
                    ← Prev
                  </button>
                {/if}
                <button
                  type="button"
                  class="btn btn-primary btn-sm btn-next"
                  onclick={() => studio.submitPracticeAnswer()}
                >
                  Check Answer
                </button>
              </div>
            {/if}
          {:else}
            <div class="next-nav-group">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                disabled={studio.practiceIndex === 0}
                onclick={() => studio.prevPracticeCard()}
              >
                ← Prev
              </button>
              <button
                type="button"
                class="btn btn-primary btn-sm btn-next"
                onclick={() => {
                  if (studio.practiceIndex < total - 1) {
                    studio.nextPracticeCard();
                  } else {
                    studio.finishPracticeRun();
                  }
                }}
              >
                {studio.practiceIndex < total - 1 ? 'Next Question →' : 'Finish Practice'}
              </button>
            </div>
          {/if}
        </div>
      </div>
    {/if}
  {:else}
    <!-- Stage 3: Completion Summary -->
    {@const totalAnswered = studio.practiceSessionScore.total}
    {@const correctAnswered = studio.practiceSessionScore.correct}
    {@const pct = totalAnswered > 0 ? Math.round((correctAnswered / totalAnswered) * 100) : 0}
    {@const missedItems = studio.getPracticeMissedItems()}
    {@const missedCount = missedItems.length}

    <div class="summary-body">
      <div class="summary-header">
        <span class="summary-kicker">Practice Complete</span>
        <h3 class="summary-title" title={getScopeSummaryLabel()}>{getScopeSummaryLabel()}</h3>
      </div>

      <div class="summary-stats-grid">
        <div class="summary-stat">
          <span class="stat-value">{correctAnswered}/{totalAnswered}</span>
          <span class="stat-label">Score</span>
        </div>
        <div class="summary-stat">
          <span class="stat-value">{pct}%</span>
          <span class="stat-label">Accuracy</span>
        </div>
        <div class="summary-stat">
          <span class="stat-value">{missedCount}</span>
          <span class="stat-label">Missed</span>
        </div>
      </div>

      {#if missedCount > 0}
        <div class="missed-section">
          <div class="missed-header">
            <span class="field-label">Missed Questions ({missedCount})</span>
            <span class="missed-hint">Click to inspect</span>
          </div>
          <div class="missed-list">
            {#each missedItems as item}
              <button
                type="button"
                class="missed-item-row"
                onclick={() => studio.jumpToPracticeCardSource(item)}
                title="Open {item.guide_id} {item.segment ? `(Lines ${item.segment})` : ''} in reader"
              >
                <div class="missed-item-top">
                  <span class="missed-item-title">{item.title || item.id}</span>
                  {#if item.segment}
                    <span class="missed-item-seg">L{item.segment}</span>
                  {/if}
                </div>
                {#if studio.practiceScope !== 'guide' && item.guide_id}
                  <span class="missed-item-guide">{item.guide_id}</span>
                {/if}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      <div class="summary-actions">
        {#if missedCount > 0}
          <button
            type="button"
            class="btn btn-primary btn-block"
            onclick={() => studio.retryMissedPracticeQuestions()}
          >
            Retry Missed ({missedCount})
          </button>
        {/if}
        <button
          type="button"
          class="btn {missedCount === 0 ? 'btn-primary' : 'btn-secondary'} btn-block"
          onclick={() => studio.restartPracticeRun()}
        >
          Restart Practice
        </button>
        <button
          type="button"
          class="btn btn-secondary btn-block"
          onclick={() => studio.exitPracticeRun()}
        >
          Back to Overview
        </button>
      </div>
    </div>
  {/if}
</div>

<style>
  .practice-runner {
    display: flex;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  /* Stage 1: Overview Setup */
  .deck-header {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border-color);
    background: var(--bg-card);
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex-shrink: 0;
  }
  .deck-scope-toggle {
    display: flex;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 2px;
  }
  .scope-btn {
    flex: 1;
    background: none;
    border: none;
    padding: 4px 5px;
    font-size: 10px;
    font-weight: 500;
    color: var(--text-dim);
    cursor: pointer;
    border-radius: 3px;
    transition: all 0.1s ease;
  }
  .scope-btn:hover {
    color: var(--text-main);
  }
  .scope-btn.active {
    background: var(--accent-white);
    color: var(--text-dark);
    font-weight: 600;
  }
  .deck-anchor-label {
    font-size: 10px;
    color: var(--text-muted);
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .tour-select {
    width: 100%;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 4px 6px;
    font-size: 11px;
    color: var(--text-main);
  }
  .tour-select:focus {
    outline: none;
    border-color: var(--border-focus);
  }
  .scope-filter-row {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }
  .scope-chip {
    background: transparent;
    border: 1px solid var(--border-color);
    border-radius: 3px;
    color: var(--text-dim);
    font-size: 9px;
    text-transform: capitalize;
    padding: 1px 5px;
    cursor: pointer;
    transition: all 0.1s ease;
  }
  .scope-chip:hover {
    color: var(--text-main);
    border-color: var(--border-focus);
  }
  .scope-chip.active {
    background: var(--accent-white);
    color: var(--text-dark);
    border-color: var(--accent-white);
    font-weight: 600;
  }

  .overview-body {
    flex: 1;
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .overview-mastery {
    display: flex;
    flex-direction: column;
    gap: 5px;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 5px;
    padding: 9px 10px;
  }
  .mastery-labels {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .mastery-count {
    font-size: 10px;
    color: var(--text-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }

  .overview-setup {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .setup-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .filter-group {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .filter-pill {
    flex: 1;
    min-width: fit-content;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    color: var(--text-dim);
    font-size: 10px;
    font-weight: 500;
    padding: 5px 7px;
    cursor: pointer;
    text-align: center;
    transition: all 0.1s ease;
  }
  .filter-pill:hover {
    color: var(--text-main);
    border-color: var(--border-focus);
  }
  .filter-pill.active {
    background: var(--accent-white);
    color: var(--text-dark);
    border-color: var(--accent-white);
    font-weight: 600;
  }
  .overview-start-row {
    margin-top: auto;
    padding-top: 6px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: center;
  }
  .start-btn {
    height: 34px;
    font-size: 12px;
  }
  .btn-link-muted {
    background: none;
    border: none;
    color: var(--text-muted);
    font-size: 10px;
    text-decoration: underline;
    cursor: pointer;
    padding: 2px 4px;
  }
  .btn-link-muted:hover {
    color: var(--text-main);
  }

  .empty-practice-state {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    padding: 20px;
    text-align: center;
    gap: 10px;
    color: var(--text-dim);
    font-size: 12px;
  }

  /* Stage 2: Focused Running Header */
  .runner-slim-header {
    padding: 8px 10px 6px 10px;
    border-bottom: 1px solid var(--border-color);
    background: var(--bg-card);
    display: flex;
    flex-direction: column;
    gap: 7px;
    flex-shrink: 0;
  }
  .runner-bar-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }
  .runner-bar-left,
  .runner-bar-right {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }
  .card-counter {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--text-muted);
    white-space: nowrap;
  }
  .type-pill {
    font-size: 8px;
    font-weight: 700;
    text-transform: uppercase;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    padding: 1px 5px;
    border-radius: 2px;
    color: var(--text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .score-badge {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    padding: 1px 5px;
    border-radius: 3px;
    font-size: 10px;
    font-weight: 600;
    color: var(--text-main);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .btn-exit-run {
    background: transparent;
    border: 1px solid var(--border-color);
    border-radius: 3px;
    padding: 2px 7px;
    font-size: 10px;
    font-weight: 500;
    color: var(--text-muted);
    cursor: pointer;
    transition: all 0.1s ease;
  }
  .btn-exit-run:hover {
    border-color: var(--border-focus);
    color: var(--text-main);
    background: var(--bg-surface);
  }
  .runner-progress-track {
    width: 100%;
    height: 3px;
    background: var(--border-color);
    border-radius: 2px;
    overflow: hidden;
  }
  .runner-progress-fill {
    height: 100%;
    background: var(--accent-white);
    transition: width 0.2s ease;
  }

  .practice-card-body {
    flex: 1;
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 11px;
  }
  .card-meta-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .guide-tag {
    font-size: 10px;
    color: var(--text-muted);
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    padding: 1px 6px;
    border-radius: 3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }
  .source-action-btn {
    margin-left: auto;
    background: transparent;
    border: 1px solid var(--border-color);
    border-radius: 3px;
    padding: 2px 6px;
    font-size: 9.5px;
    font-weight: 500;
    color: var(--text-muted);
    cursor: pointer;
    transition: all 0.1s ease;
    white-space: nowrap;
  }
  .source-action-btn:hover {
    border-color: var(--border-focus);
    color: var(--text-main);
    background: var(--bg-card);
  }
  .source-action-btn.is-revealed {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    color: var(--text-dim);
  }
  .card-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--text-main);
  }
  .card-prompt {
    font-size: 12.5px;
    line-height: 1.55;
  }
  .interaction-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .result-banner {
    padding: 8px 10px;
    border-radius: 4px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .result-correct {
    background: rgba(63, 185, 80, 0.12);
    border: 1px solid rgba(63, 185, 80, 0.4);
    color: #3fb950;
  }
  .result-wrong {
    background: rgba(248, 81, 73, 0.12);
    border: 1px solid rgba(248, 81, 73, 0.4);
    color: #f85149;
  }
  .result-title {
    font-weight: 700;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .result-feedback {
    font-size: 11px;
    color: var(--text-main);
  }
  .result-feedback :global(p:first-child) {
    margin-top: 0;
  }
  .result-feedback :global(p:last-child) {
    margin-bottom: 0;
  }
  .practice-actions-row {
    margin-top: auto;
    padding-top: 8px;
  }
  .btn-block {
    width: 100%;
    padding: 7px;
    font-size: 11.5px;
    font-weight: 600;
  }
  .next-nav-group {
    display: flex;
    gap: 6px;
  }
  .btn-next {
    flex: 1;
    height: 30px;
    font-size: 11.5px;
  }

  /* Stage 3: Summary */
  .summary-body {
    flex: 1;
    overflow-y: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .summary-header {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .summary-kicker {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: var(--text-dim);
  }
  .summary-title {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-main);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .summary-stats-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }
  .summary-stat {
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 5px;
    padding: 10px 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }
  .stat-value {
    font-size: 16px;
    font-weight: 700;
    color: var(--text-main);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .stat-label {
    font-size: 9px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--text-dim);
    font-weight: 600;
  }
  .missed-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .missed-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .missed-hint {
    font-size: 9px;
    color: var(--text-dim);
  }
  .missed-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 220px;
    overflow-y: auto;
  }
  .missed-item-row {
    width: 100%;
    text-align: left;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 6px 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    cursor: pointer;
    color: inherit;
    transition: border-color 0.1s ease, background 0.1s ease;
  }
  .missed-item-row:hover {
    border-color: var(--border-focus);
    background: var(--bg-card-hover);
  }
  .missed-item-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }
  .missed-item-title {
    font-size: 11px;
    font-weight: 500;
    color: var(--text-main);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .missed-item-seg {
    font-size: 9px;
    color: var(--text-dim);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    flex-shrink: 0;
  }
  .missed-item-guide {
    font-size: 9.5px;
    color: var(--text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .summary-actions {
    margin-top: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: 4px;
  }
</style>
