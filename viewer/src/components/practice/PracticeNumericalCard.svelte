<script lang="ts">
  import { renderMarkdownWithLatex } from '../../markdown';
  import {
    formatExpectedNumericSpec,
    formatNumericValue,
    parseNumericExpression
  } from '../../stores/numericGrading';
  import { evaluateLatexToNumber, preloadComputeEngine } from '../../stores/mathGrading';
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

  let rawInput = $derived<string>(answer.rawInput ?? '');
  let useMathLive = $derived(Boolean(answer.useMathLive));
  let parsed = $derived(!useMathLive ? parseNumericExpression(rawInput) : null);
  let expected = $derived(formatExpectedNumericSpec(card.numeric));
  let unit = $derived((card.numeric?.unit || '').trim());
  let inputStatus = $derived<'' | 'correct' | 'wrong' | 'warn'>(
    checked
      ? (result?.isCorrect ? 'correct' : 'wrong')
      : (answer.validationError ? 'warn' : '')
  );

  // Live evaluated preview when typing in MathLive visual mode
  let latexPreviewVal = $state<string>('');
  let latexPreviewErr = $state<string>('');
  let evalSeq = 0;

  $effect(() => {
    if (!useMathLive || checked) {
      latexPreviewVal = '';
      latexPreviewErr = '';
      return;
    }
    preloadComputeEngine();
    const input = rawInput.trim();
    if (!input) {
      latexPreviewVal = '';
      latexPreviewErr = '';
      return;
    }
    const seq = ++evalSeq;
    const timer = setTimeout(() => {
      void evaluateLatexToNumber(input).then((res) => {
        if (seq !== evalSeq) return;
        if (res.ok) {
          latexPreviewVal = formatNumericValue(res.value);
          latexPreviewErr = '';
        } else {
          latexPreviewVal = '';
          latexPreviewErr = res.empty ? '' : res.error;
        }
      });
    }, 150);
    return () => clearTimeout(timer);
  });

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }
</script>

<div class="practice-numerical-container">
  <div class="numeric-header-row">
    <span class="field-label">
      {#if useMathLive}
        Enter a numerical expression using the math editor:
      {:else}
        Enter a number or math expression (e.g. <code>1/2</code>, <code>pi/4</code>, <code>sqrt(2)</code>):
      {/if}
    </span>
    {#if !checked}
      <button
        type="button"
        class="fx-toggle-btn {useMathLive ? 'is-active' : ''}"
        onclick={() => {
          answer.useMathLive = !useMathLive;
          if (!useMathLive) preloadComputeEngine();
        }}
        title={useMathLive ? 'Switch to plain text input' : 'Switch to visual MathLive editor'}
      >
        {useMathLive ? 'Text' : 'fx'}
      </button>
    {/if}
  </div>

  <div class="numeric-input-row">
    {#if useMathLive}
      <MathFieldInput
        bind:value={answer.rawInput}
        disabled={checked}
        placeholder="Enter value..."
        status={inputStatus}
        onInput={clearValidation}
        {onSubmit}
      />
    {:else}
      <input
        type="text"
        class="input-field numeric-input {inputStatus ? `input-${inputStatus}` : ''}"
        placeholder="Enter value..."
        disabled={checked}
        bind:value={answer.rawInput}
        oninput={clearValidation}
        onkeydown={handleKeydown}
      />
    {/if}
    {#if unit}
      <span class="numeric-unit-badge qst-inline-md">{@html renderMarkdownWithLatex(unit, true)}</span>
    {/if}
    {#if checked && result}
      <span class="numeric-status-badge {result.isCorrect ? 'spot-correct' : 'spot-wrong'}">
        {result.isCorrect ? '✓' : '✗'}
      </span>
    {/if}
  </div>

  {#if !checked}
    {#if answer.validationError}
      <div class="numeric-validation-warning">{answer.validationError}</div>
    {:else if useMathLive && rawInput.trim() !== ''}
      {#if latexPreviewVal}
        <div class="numeric-live-preview">
          <span class="preview-eq">=</span>
          <span class="preview-val">{latexPreviewVal}</span>
        </div>
      {:else if latexPreviewErr}
        <div class="numeric-syntax-hint">{latexPreviewErr}</div>
      {/if}
    {:else if !useMathLive && rawInput.trim() !== '' && parsed}
      {#if parsed.ok && parsed.isExpression}
        <div class="numeric-live-preview">
          <span class="preview-eq">=</span>
          <span class="preview-val">{formatNumericValue(parsed.value)}</span>
        </div>
      {:else if !parsed.ok && !parsed.empty}
        <div class="numeric-syntax-hint">{parsed.error}</div>
      {/if}
    {/if}
  {:else}
    {#if !result?.isCorrect || expected.primaryIsMarkdown || expected.toleranceNote}
      <div class="numeric-expected-box">
        <span class="expected-label">Expected:</span>
        <span class="expected-value qst-inline-md">
          {#if expected.primaryIsMarkdown}
            {@html renderMarkdownWithLatex(expected.primary, true)}
          {:else}
            <strong>{expected.primary}</strong>
          {/if}
        </span>
        {#if expected.unit}
          <span class="expected-unit qst-inline-md">{@html renderMarkdownWithLatex(expected.unit, true)}</span>
        {/if}
        {#if expected.toleranceNote}
          <span class="expected-tol">({expected.toleranceNote})</span>
        {/if}
      </div>
    {/if}

    {#if card.solution}
      <div class="numeric-solution-box">
        <span class="field-label">Worked Solution:</span>
        <div class="qst-prose">
          {@html renderMarkdownWithLatex(card.solution)}
        </div>
      </div>
    {/if}
  {/if}
</div>

<style>
  .practice-numerical-container {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .numeric-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .fx-toggle-btn {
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
  .fx-toggle-btn:hover {
    border-color: var(--border-focus);
    color: var(--text-main);
  }
  .fx-toggle-btn.is-active {
    background: var(--selection-bg);
    border-color: var(--accent-white);
    color: var(--text-main);
  }
  .field-label code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
    background: var(--bg-surface);
    padding: 0 3px;
    border-radius: 2px;
  }
  .numeric-input-row {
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
  .numeric-input {
    flex: 1;
    min-width: 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .numeric-input:focus {
    outline: none;
    border-color: var(--border-focus);
  }
  .numeric-input.input-correct {
    border-color: #3fb950;
    background: rgba(63, 185, 80, 0.1);
  }
  .numeric-input.input-wrong {
    border-color: #f85149;
    background: rgba(248, 81, 73, 0.1);
  }
  .numeric-input.input-warn {
    border-color: #d29922;
  }
  .numeric-unit-badge {
    display: inline-flex;
    align-items: center;
    padding: 4px 8px;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    font-size: 11px;
    color: var(--text-muted);
    flex-shrink: 0;
  }
  .numeric-status-badge {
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
  .numeric-live-preview {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--text-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    padding-left: 2px;
  }
  .preview-eq {
    color: var(--text-dim);
  }
  .preview-val {
    color: var(--text-main);
  }
  .numeric-syntax-hint {
    font-size: 10px;
    color: #e3b341;
    padding-left: 2px;
  }
  .numeric-validation-warning {
    font-size: 11px;
    color: #e3b341;
    background: rgba(210, 153, 34, 0.12);
    border: 1px solid rgba(210, 153, 34, 0.35);
    border-radius: 4px;
    padding: 5px 8px;
  }
  .numeric-expected-box {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    padding: 6px 8px;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    font-size: 11px;
    color: var(--text-main);
  }
  .expected-label {
    color: var(--text-dim);
    font-weight: 600;
    text-transform: uppercase;
    font-size: 9px;
    letter-spacing: 0.4px;
  }
  .expected-unit {
    color: var(--text-muted);
  }
  .expected-tol {
    color: var(--text-dim);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
  }
  .numeric-solution-box {
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
</style>
