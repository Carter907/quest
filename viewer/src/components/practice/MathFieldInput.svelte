<script lang="ts" module>
  let mathliveReadyPromise: Promise<void> | null = null;
  let mathliveLoaded = false;

  export function ensureMathLiveLoaded(): Promise<void> {
    if (mathliveLoaded) return Promise.resolve();
    if (!mathliveReadyPromise) {
      mathliveReadyPromise = import('mathlive').then((mod) => {
        const MF = mod.MathfieldElement;
        if (MF) {
          MF.fontsDirectory = '/assets/mathlive/fonts';
          MF.soundsDirectory = null;
        }
        mathliveLoaded = true;
      });
    }
    return mathliveReadyPromise;
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import type { MathfieldElement } from 'mathlive';

  let {
    value = $bindable(''),
    disabled = false,
    placeholder = '',
    status = '' as '' | 'correct' | 'wrong' | 'warn',
    compact = false,
    onInput,
    onSubmit
  }: {
    value: string;
    disabled?: boolean;
    placeholder?: string;
    status?: '' | 'correct' | 'wrong' | 'warn';
    compact?: boolean;
    onInput?: (val: string) => void;
    onSubmit?: () => void;
  } = $props();

  let ready = $state(mathliveLoaded);
  let loadError = $state('');
  let hostEl = $state<HTMLDivElement | null>(null);
  let focused = $state(false);
  let keyboardVisible = $state(false);
  let isKeypadActive = $derived(focused && keyboardVisible && !disabled);
  let showPlaceholder = $derived(
    ready && !loadError && Boolean(placeholder) && !(value || '') && !focused
  );

  let mfEl: MathfieldElement | null = null;
  let detachFieldListeners: (() => void) | null = null;
  let detachVkListeners: (() => void) | null = null;

  function getVirtualKeyboard(): any {
    if (typeof window === 'undefined') return null;
    return (window as any).mathVirtualKeyboard ?? null;
  }

  function syncKeyboardVisible() {
    const vk = getVirtualKeyboard();
    keyboardVisible = Boolean(vk?.visible);
  }

  function hideKeyboardIfOpen() {
    const vk = getVirtualKeyboard();
    if (vk?.visible) {
      try {
        vk.hide();
      } catch {
        // ignore keyboard hide errors
      }
    }
    keyboardVisible = false;
  }

  function attachVirtualKeyboardListeners() {
    if (detachVkListeners) return;
    const vk = getVirtualKeyboard();
    if (!vk || typeof vk.addEventListener !== 'function') return;

    const handleVkChange = () => {
      syncKeyboardVisible();
    };
    vk.addEventListener('virtual-keyboard-toggle', handleVkChange);
    vk.addEventListener('geometrychange', handleVkChange);
    syncKeyboardVisible();

    detachVkListeners = () => {
      if (typeof vk.removeEventListener === 'function') {
        vk.removeEventListener('virtual-keyboard-toggle', handleVkChange);
        vk.removeEventListener('geometrychange', handleVkChange);
      }
      detachVkListeners = null;
    };
  }

  function toggleVirtualKeyboard() {
    if (disabled || !mfEl) return;
    const vk = getVirtualKeyboard();
    if (!vk) return;

    if (focused && vk.visible) {
      vk.hide();
      keyboardVisible = false;
    } else {
      mfEl.focus();
      vk.show();
      focused = true;
      keyboardVisible = true;
    }
  }

  onMount(() => {
    let cancelled = false;
    ensureMathLiveLoaded()
      .then(() => {
        if (!cancelled) {
          ready = true;
          attachVirtualKeyboardListeners();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          loadError = err?.message || 'Failed to load MathLive.';
        }
      });

    return () => {
      cancelled = true;
      if (focused) {
        hideKeyboardIfOpen();
      }
      detachVkListeners?.();
      detachFieldListeners?.();
      if (mfEl && mfEl.parentNode) {
        mfEl.parentNode.removeChild(mfEl);
      }
      mfEl = null;
    };
  });

  // Mount and wire the <math-field> custom element once MathLive is loaded
  $effect(() => {
    if (!ready || !hostEl) return;

    if (!mfEl) {
      attachVirtualKeyboardListeners();

      const el = document.createElement('math-field') as MathfieldElement;
      el.className = 'qst-math-field';
      el.mathVirtualKeyboardPolicy = 'manual';
      el.smartMode = false;
      el.smartFence = true;
      el.smartSuperscript = true;
      el.removeExtraneousParentheses = false;
      el.value = value || '';
      el.readOnly = disabled;

      const handleInput = () => {
        const nextVal = el.value;
        if (nextVal !== value) {
          value = nextVal;
        }
        onInput?.(nextVal);
      };

      const handleKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey && !disabled && onSubmit) {
          e.preventDefault();
          e.stopPropagation();
          onSubmit();
        }
      };

      const handleFocus = () => {
        focused = true;
        syncKeyboardVisible();
      };

      const handleBlur = () => {
        focused = false;
        syncKeyboardVisible();
      };

      el.addEventListener('input', handleInput);
      el.addEventListener('keydown', handleKeydown, true);
      el.addEventListener('focus', handleFocus);
      el.addEventListener('blur', handleBlur);

      detachFieldListeners = () => {
        el.removeEventListener('input', handleInput);
        el.removeEventListener('keydown', handleKeydown, true);
        el.removeEventListener('focus', handleFocus);
        el.removeEventListener('blur', handleBlur);
        detachFieldListeners = null;
      };

      hostEl.innerHTML = '';
      hostEl.appendChild(el);
      mfEl = el;
    }
  });

  // Sync external value changes into <math-field> without disturbing caret when typing
  $effect(() => {
    const current = value || '';
    if (mfEl && mfEl.value !== current) {
      mfEl.value = current;
    }
  });

  // Sync readOnly / disabled state
  $effect(() => {
    if (mfEl) {
      mfEl.readOnly = disabled;
      if (disabled && focused) {
        hideKeyboardIfOpen();
      }
    }
  });
</script>

<div
  class="mathfield-shell {compact ? 'is-compact' : ''} {disabled ? 'is-disabled' : ''} {status ? `status-${status}` : ''}"
>
  <div class="mathfield-editor-wrap">
    {#if loadError}
      <input
        type="text"
        class="fallback-input"
        bind:value
        {disabled}
        {placeholder}
        oninput={() => onInput?.(value)}
        onkeydown={(e) => {
          if (e.key === 'Enter' && !disabled && onSubmit) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
    {:else if !ready}
      <div class="mathfield-loading">Loading math editor...</div>
    {/if}

    <div
      class="mathfield-host"
      bind:this={hostEl}
      style:display={ready && !loadError ? 'block' : 'none'}
    ></div>

    {#if showPlaceholder}
      <span class="mathfield-placeholder" aria-hidden="true">{placeholder}</span>
    {/if}
  </div>

  {#if ready && !loadError && !disabled}
    <button
      type="button"
      class="keypad-toggle-btn {isKeypadActive ? 'is-active' : ''}"
      aria-label="Toggle math keypad"
      aria-pressed={isKeypadActive}
      title={isKeypadActive ? 'Hide math keypad' : 'Show math keypad'}
      onmousedown={(e) => e.preventDefault()}
      onclick={toggleVirtualKeyboard}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
        <path d="M4.25 6.5h.5M7 6.5h.5M9.75 6.5h.5M12 6.5h-.25" />
        <path d="M4.25 8.75h.5M7 8.75h.5M9.75 8.75h.5M12 8.75h-.25" />
        <path d="M5.25 10.75h5.5" />
      </svg>
    </button>
  {/if}
</div>

<style>
  .mathfield-shell {
    flex: 1;
    min-width: 0;
    min-height: 38px;
    display: flex;
    align-items: stretch;
    background: var(--bg-card);
    border: 1px solid var(--border-color);
    border-radius: 4px;
    transition: border-color 0.12s ease, background 0.12s ease, box-shadow 0.12s ease;
    overflow: hidden;
    box-sizing: border-box;
  }
  .mathfield-shell.is-compact {
    min-height: 32px;
  }
  .mathfield-shell:focus-within:not(.is-disabled):not(.status-correct):not(.status-wrong) {
    border-color: var(--border-focus);
    box-shadow: 0 0 0 1px var(--border-focus);
  }
  .mathfield-shell.is-disabled {
    opacity: 0.9;
  }
  .mathfield-shell.status-correct {
    border-color: #3fb950;
    background: rgba(63, 185, 80, 0.1);
  }
  .mathfield-shell.status-wrong {
    border-color: #f85149;
    background: rgba(248, 81, 73, 0.1);
  }
  .mathfield-shell.status-warn {
    border-color: #d29922;
  }

  .mathfield-editor-wrap {
    flex: 1;
    min-width: 0;
    position: relative;
    display: flex;
    align-items: center;
  }
  .mathfield-host {
    width: 100%;
    min-width: 0;
  }
  .mathfield-placeholder {
    position: absolute;
    left: 9px;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    pointer-events: none;
    user-select: none;
    color: var(--text-dim);
    font-size: 12px;
    line-height: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mathfield-shell.is-compact .mathfield-placeholder {
    left: 7px;
    font-size: 11px;
  }

  .mathfield-shell :global(math-field.qst-math-field) {
    display: block;
    width: 100%;
    box-sizing: border-box;
    padding: 0;
    margin: 0;
    font-size: 14px;
    line-height: 1.25;
    background: transparent;
    color: var(--text-main);
    border: none;
    outline: none;
    box-shadow: none;
    --caret-color: var(--accent-white, #ffffff);
    --selection-background-color: rgba(88, 166, 255, 0.28);
    --selection-color: var(--text-main);
    --contains-highlight-background-color: rgba(255, 255, 255, 0.06);
    --primary: #58a6ff;
  }
  .mathfield-shell.is-compact :global(math-field.qst-math-field) {
    font-size: 13px;
  }
  .mathfield-shell :global(math-field.qst-math-field:focus),
  .mathfield-shell :global(math-field.qst-math-field:focus-within) {
    outline: none;
    box-shadow: none;
  }
  .mathfield-shell :global(math-field.qst-math-field::part(container)) {
    display: flex;
    align-items: center;
    padding: 4px 8px;
    min-height: 36px;
    width: 100%;
    box-sizing: border-box;
  }
  .mathfield-shell.is-compact :global(math-field.qst-math-field::part(container)) {
    padding: 3px 6px;
    min-height: 30px;
  }
  .mathfield-shell :global(math-field.qst-math-field::part(content)) {
    display: flex;
    align-items: center;
    padding: 0;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
  }
  .mathfield-shell :global(math-field.qst-math-field::part(menu-toggle)),
  .mathfield-shell :global(math-field.qst-math-field::part(virtual-keyboard-toggle)) {
    display: none;
  }

  .keypad-toggle-btn {
    width: 34px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    border-left: 1px solid var(--border-color);
    color: var(--text-dim);
    cursor: pointer;
    padding: 0;
    transition: color 0.12s ease, background 0.12s ease;
  }
  .mathfield-shell.is-compact .keypad-toggle-btn {
    width: 28px;
  }
  .keypad-toggle-btn:hover {
    color: var(--text-main);
    background: var(--bg-card-hover);
  }
  .keypad-toggle-btn.is-active {
    color: var(--text-main);
    background: var(--selection-bg);
  }
  .keypad-toggle-btn:focus-visible {
    outline: none;
    background: var(--bg-card-hover);
    color: var(--text-main);
  }

  .mathfield-loading {
    padding: 7px 8px;
    font-size: 11px;
    color: var(--text-dim);
  }
  .fallback-input {
    width: 100%;
    box-sizing: border-box;
    background: transparent;
    border: none;
    padding: 6px 8px;
    font-size: 12px;
    color: var(--text-main);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    outline: none;
  }
</style>
