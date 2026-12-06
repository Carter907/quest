<script lang="ts">
  import { onMount } from 'svelte';
  import { renderMarkdownWithLatex } from '../../markdown';
  import { getExpectedMathAnswers, preloadComputeEngine } from '../../stores/mathGrading';
  import type { PracticeResultState } from '../../stores/types';
  import type { quiz } from '../../data/models';
  import MathFieldInput from './MathFieldInput.svelte';

  let {
    card,
    answer,
    checked,
    result,
    onSubmit
  }: {
    card: quiz.QuizItemDTO;
    answer: Record<string, any>;
    checked: boolean;
    result: PracticeResultState | null;
    onSubmit?: () => void;
  } = $props();

  onMount(() => {
    preloadComputeEngine();
  });

  let expectedAnswers = $derived(getExpectedMathAnswers(card.math));
  let isExactMode = $derived((card.math?.grading_mode || '').toLowerCase() === 'exact');
  let rawMode = $derived(Boolean(answer.rawMode));
  let inputStatus = $derived<'' | 'correct' | 'wrong' | 'warn'>(
    checked
      ? (result?.isCorrect ? 'correct' : 'wrong')
      : (answer.validationError ? 'warn' : '')
  );

  function clearValidation() {
    if (answer.validationError) {
      answer.validationError = '';
    }
  }

  function handleRawKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }
</script>

<div class="practice-math-container">
  <div class="math-header-row">
    <div class="math-label-group">
      <span class="field-label">Enter a mathematical expression:</span>
      {#if isExactMode}
        <span class="exact-mode-pill" title="Answer must match the required algebraic form">Exact Form</span>
      {/if}
    </div>
    {#if !checked}
      <button
        type="button"
        class="mode-switch-btn {rawMode ? 'is-active' : ''}"
        onclick={() => { answer.rawMode = !rawMode; }}
        title={rawMode ? 'Switch to visual MathLive editor' : 'Switch to raw LaTeX input'}
      >
        {rawMode ? 'Visual' : 'LaTeX'}
      </button>
    {/if}
  </div>

  <div class="math-input-row">
    {#if rawMode}
      <input
        type="text"
        class="input-field raw-latex-input {inputStatus ? `input-${inputStatus}` : ''}"
        placeholder={'e.g. 3x^2 + 2 or \\frac{1}{2}'}
        disabled={checked}
        bind:value={answer.latex}
        oninput={clearValidation}
        onkeydown={handleRawKeydown}
      />
    {:else}
      <MathFieldInput
        bind:value={answer.latex}
        disabled={checked}
        placeholder="Type math..."
        status={inputStatus}
        onInput={clearValidation}
        {onSubmit}
      />
    {/if}
    {#if checked && result}
      <span class="math-status-badge {result.isCorrect ? 'spot-correct' : 'spot-wrong'}">
        {result.isCorrect ? '✓' : '✗'}
      </span>
    {/if}
  </div>

  {#if !checked}
    {#if rawMode && (answer.latex || '').trim() !== ''}
      <div class="raw-preview-row">
        <span class="preview-tag">Preview:</span>
        <span class="qst-inline-md">{@html renderMarkdownWithLatex(`$${answer.latex}$`, true)}</span>
      </div>
    {/if}
    {#if answer.validationError}
      <div class="math-validation-warning">{answer.validationError}</div>
    {/if}
  {:else}
    {#if expectedAnswers.length > 0 && !result?.isCorrect}
      <div class="math-expected-box">
        <span class="expected-label">{expectedAnswers.length > 1 ? 'Expected (any):' : 'Expected:'}</span>
        <div class="expected-list">
          {#each expectedAnswers as exp, idx}
            {#if idx > 0}
              <span class="expected-or">or</span>
            {/if}
            <span class="expected-expr qst-inline-md">{@html renderMarkdownWithLatex(`$${exp}$`, true)}</span>
          {/each}
        </div>
      </div>
    {/if}

    {#if card.solution}
      <div class="math-solution-box">
        <span class="field-label">Worked Solution:</span>
        <div class="qst-prose">
          {@html renderMarkdownWithLatex(card.solution)}
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .practice-math-container {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .math-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .math-label-group {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .exact-mode-pill {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    padding: 1px 5px;
    border-radius: 3px;
    background: rgba(88, 166, 255, 0.12);
    border: 1px solid rgba(88, 166, 255, 0.35);
    color: #58a6ff;
  }
  .mode-switch-btn {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 3px;
    padding: 2px 6px;
    font-size: 9.5px;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    color: var(--text-dim);
    cursor: pointer;
    flex-shrink: 0;
  }
  .mode-switch-btn:hover {
    border-color: var(--border-focus);
    color: var(--text-main);
  }
  .mode-switch-btn.is-active {
    background: var(--selection-bg);
    border-color: var(--accent-white);
    color: var(--text-main);
  }
  .math-input-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .input-field {
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 6px 8px;
    font-size: 12px;
    color: var(--text-main);
  }
  .raw-latex-input {
    flex: 1;
    min-width: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .raw-latex-input:focus {
    outline: none;
    border-color: var(--border-focus);
  }
  .raw-latex-input.input-correct {
    border-color: #3fb950;
    background: rgba(63, 185, 80, 0.1);
  }
  .raw-latex-input.input-wrong {
    border-color: #f85149;
    background: rgba(248, 81, 73, 0.1);
  }
  .raw-latex-input.input-warn {
    border-color: #d29922;
  }
  .math-status-badge {
    font-size: 11px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 3px;
    flex-shrink: 0;
  }
  .spot-correct {
    color: #4ade80;
    background: rgba(74, 222, 128, 0.1);
    border: 1px solid rgba(74, 222, 128, 0.25);
  }
  .spot-wrong {
    color: #f87171;
    background: rgba(248, 113, 113, 0.1);
    border: 1px solid rgba(248, 113, 113, 0.25);
  }
  .raw-preview-row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: 4px;
    font-size: 12px;
  }
  .preview-tag {
    font-size: 9.5px;
    font-weight: 600;
    text-transform: uppercase;
    color: var(--text-dim);
  }
  .math-validation-warning {
    font-size: 11px;
    color: #e3b341;
    background: rgba(210, 153, 34, 0.12);
    border: 1px solid rgba(210, 153, 34, 0.35);
    border-radius: 4px;
    padding: 5px 8px;
  }
  .math-expected-box {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px 8px;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    font-size: 12px;
    color: var(--text-main);
  }
  .expected-label {
    color: var(--text-dim);
    font-weight: 600;
    text-transform: uppercase;
    font-size: 9px;
    letter-spacing: 0.4px;
  }
  .expected-list {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }
  .expected-or {
    font-size: 10px;
    color: var(--text-dim);
  }
  .math-solution-box {
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
</style>
