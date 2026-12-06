<script lang="ts">
  import { onMount } from 'svelte';
  import { renderMarkdownWithLatex } from '../../markdown';
  import {
    formatExpectedNumericSpec,
    formatNumericValue,
    parseNumericExpression
  } from '../../stores/numericGrading';
  import { getExpectedMathAnswers, preloadComputeEngine } from '../../stores/mathGrading';
  import type { PracticeResultState } from '../../stores/types';
  import RichOptionSelect from './RichOptionSelect.svelte';
  import MathFieldInput from './MathFieldInput.svelte';
  import type { quiz } from '../../data/models';

  let {
    card,
    answer,
    checked,
    result = null,
    onSubmit
  }: {
    card: quiz.QuizItemDTO;
    answer: Record<string, any>;
    checked: boolean;
    result?: PracticeResultState | null;
    onSubmit?: () => void;
  } = $props();

  onMount(() => {
    const hasMathBlank = Object.values(card.blanks || {}).some(b => b.type === 'math');
    if (hasMathBlank) {
      preloadComputeEngine();
    }
  });

  function clearValidation() {
    if (answer.validationError) answer.validationError = '';
  }

  function toggleBlankInputMode(tok: string) {
    if (!answer.inputModes) answer.inputModes = {};
    answer.inputModes[tok] = !answer.inputModes[tok];
    if (answer.inputModes[tok]) {
      preloadComputeEngine();
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !checked && onSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }
</script>

<div class="practice-blanks-container">
  <span class="field-label">Fill in each blank token:</span>
  {#each Object.entries(card.blanks || {}) as [tok, def]}
    {@const rawVal = (answer.blanks && answer.blanks[tok]) || ''}
    {@const isNumeric = def.type === 'numeric'}
    {@const isMath = def.type === 'math'}
    {@const modeFlag = Boolean(answer.inputModes && answer.inputModes[tok])}
    {@const parsed = isNumeric && !modeFlag ? parseNumericExpression(rawVal) : null}
    {@const blankStatus = checked && result?.blankResults ? result.blankResults[tok] : undefined}
    {@const fieldStatus = blankStatus === true ? 'correct' : (blankStatus === false ? 'wrong' : '')}
    {@const unit = isNumeric ? (def.unit || '').trim() : ''}
    {@const expectedNum = isNumeric ? formatExpectedNumericSpec(def) : null}
    {@const expectedMath = isMath ? getExpectedMathAnswers(def) : []}

    <div class="practice-blank-item">
      <div class="practice-blank-row">
        <span class="blank-tag">[{tok}]</span>
        {#if def.type === 'dropdown'}
          <div class="blank-control-wrap">
            <RichOptionSelect
              bind:value={answer.blanks[tok]}
              options={(answer.dropdownOptions && answer.dropdownOptions[tok]) || def.options || []}
              placeholder="Select an option..."
              disabled={checked}
            />
          </div>
        {:else if isMath}
          {#if modeFlag}
            <input
              type="text"
              class="input-field blank-input numeric-input {fieldStatus ? `input-${fieldStatus}` : ''}"
              placeholder="Raw LaTeX..."
              disabled={checked}
              bind:value={answer.blanks[tok]}
              oninput={clearValidation}
              onkeydown={handleKeydown}
            />
          {:else}
            <MathFieldInput
              bind:value={answer.blanks[tok]}
              disabled={checked}
              placeholder="Math..."
              compact={true}
              status={fieldStatus}
              onInput={clearValidation}
              {onSubmit}
            />
          {/if}
          {#if !checked}
            <button
              type="button"
              class="blank-mode-btn {modeFlag ? 'is-active' : ''}"
              onclick={() => toggleBlankInputMode(tok)}
              title={modeFlag ? 'Switch to visual MathLive editor' : 'Switch to raw LaTeX input'}
            >
              {modeFlag ? 'Vis' : 'TeX'}
            </button>
          {/if}
        {:else if isNumeric}
          {#if modeFlag}
            <MathFieldInput
              bind:value={answer.blanks[tok]}
              disabled={checked}
              placeholder="Value..."
              compact={true}
              status={fieldStatus}
              onInput={clearValidation}
              {onSubmit}
            />
          {:else}
            <input
              type="text"
              class="input-field blank-input numeric-input {fieldStatus ? `input-${fieldStatus}` : ''}"
              placeholder="Number or expr (e.g. pi/4)..."
              disabled={checked}
              bind:value={answer.blanks[tok]}
              oninput={clearValidation}
              onkeydown={handleKeydown}
            />
          {/if}
          {#if unit}
            <span class="blank-unit-badge qst-inline-md">{@html renderMarkdownWithLatex(unit, true)}</span>
          {/if}
          {#if !checked}
            <button
              type="button"
              class="blank-mode-btn {modeFlag ? 'is-active' : ''}"
              onclick={() => toggleBlankInputMode(tok)}
              title={modeFlag ? 'Switch to plain text input' : 'Switch to visual MathLive editor'}
            >
              {modeFlag ? 'Txt' : 'fx'}
            </button>
          {/if}
        {:else}
          <input
            type="text"
            class="input-field blank-input {fieldStatus ? `input-${fieldStatus}` : ''}"
            placeholder="Enter answer..."
            disabled={checked}
            bind:value={answer.blanks[tok]}
            onkeydown={handleKeydown}
          />
        {/if}

        {#if blankStatus !== undefined}
          <span class="blank-spot-badge {blankStatus ? 'spot-correct' : 'spot-wrong'}">
            {blankStatus ? '✓' : '✗'}
          </span>
        {/if}
      </div>

      {#if !checked && isNumeric && !modeFlag && rawVal.trim() !== '' && parsed}
        {#if parsed.ok && parsed.isExpression}
          <div class="blank-sub-line blank-live-preview">
            = {formatNumericValue(parsed.value)}
          </div>
        {:else if !parsed.ok && !parsed.empty}
          <div class="blank-sub-line blank-syntax-hint">
            {parsed.error}
          </div>
        {/if}
      {/if}

      {#if !checked && isMath && modeFlag && rawVal.trim() !== ''}
        <div class="blank-sub-line blank-math-preview qst-inline-md">
          {@html renderMarkdownWithLatex(`$${rawVal}$`, true)}
        </div>
      {/if}

      {#if checked && blankStatus === false}
        <div class="blank-sub-line blank-expected-line">
          <span class="expected-label">Expected:</span>
          {#if def.type === 'dropdown'}
            <span class="qst-inline-md">{@html renderMarkdownWithLatex(def.correct || '', true)}</span>
          {:else if isNumeric && expectedNum}
            <span class="qst-inline-md">
              {#if expectedNum.primaryIsMarkdown}
                {@html renderMarkdownWithLatex(expectedNum.primary, true)}
              {:else}
                <strong>{expectedNum.primary}</strong>
              {/if}
            </span>
            {#if expectedNum.unit}
              <span class="expected-unit qst-inline-md">{@html renderMarkdownWithLatex(expectedNum.unit, true)}</span>
            {/if}
            {#if expectedNum.toleranceNote}
              <span class="expected-tol">({expectedNum.toleranceNote})</span>
            {/if}
          {:else if isMath && expectedMath.length > 0}
            {#each expectedMath as exp, idx}
              {#if idx > 0}
                <span class="expected-or">or</span>
              {/if}
              <span class="qst-inline-md">{@html renderMarkdownWithLatex(`$${exp}$`, true)}</span>
            {/each}
          {:else}
            <strong>{(def.answers || []).join(' | ')}</strong>
          {/if}
        </div>
      {/if}
    </div>
  {/each}

  {#if !checked && answer.validationError}
    <div class="blank-validation-warning">{answer.validationError}</div>
  {/if}
</div>

<style>
  .practice-blanks-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .practice-blank-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .practice-blank-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .blank-control-wrap {
    flex: 1;
    min-width: 0;
  }
  .blank-tag {
    font-family: monospace;
    font-weight: 700;
    font-size: 11px;
    color: var(--text-dim);
    min-width: 32px;
    flex-shrink: 0;
  }
  .input-field {
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    padding: 6px 8px;
    font-size: 11px;
    color: var(--text-main);
  }
  .blank-input {
    flex: 1;
    min-width: 0;
  }
  .blank-input:focus {
    outline: none;
    border-color: var(--border-focus);
  }
  .numeric-input {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .input-correct {
    border-color: #3fb950;
    background: rgba(63, 185, 80, 0.1);
  }
  .input-wrong {
    border-color: #f85149;
    background: rgba(248, 81, 73, 0.1);
  }
  .blank-unit-badge {
    display: inline-flex;
    align-items: center;
    padding: 3px 7px;
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    font-size: 11px;
    color: var(--text-muted);
    flex-shrink: 0;
  }
  .blank-mode-btn {
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    border-radius: 3px;
    padding: 3px 5px;
    font-size: 9px;
    font-weight: 600;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    color: var(--text-dim);
    cursor: pointer;
    flex-shrink: 0;
  }
  .blank-mode-btn:hover {
    border-color: var(--border-focus);
    color: var(--text-main);
  }
  .blank-mode-btn.is-active {
    background: var(--selection-bg);
    border-color: var(--accent-white);
    color: var(--text-main);
  }
  .blank-spot-badge {
    font-size: 11px;
    font-weight: 700;
    padding: 1px 5px;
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
  .blank-sub-line {
    padding-left: 38px;
    font-size: 10px;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
  }
  .blank-live-preview {
    color: var(--text-muted);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  }
  .blank-math-preview {
    color: var(--text-muted);
    font-size: 11px;
  }
  .blank-syntax-hint {
    color: #e3b341;
  }
  .blank-expected-line {
    color: var(--text-main);
    font-size: 11px;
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
  .expected-or {
    color: var(--text-dim);
    font-size: 10px;
  }
  .blank-validation-warning {
    font-size: 11px;
    color: #e3b341;
    background: rgba(210, 153, 34, 0.12);
    border: 1px solid rgba(210, 153, 34, 0.35);
    border-radius: 4px;
    padding: 5px 8px;
  }
</style>
