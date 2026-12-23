import { useEffect, useRef, useState } from 'react';
import type { MathfieldElement } from 'mathlive';
import { useQstCapabilities } from '../../backend';

let mathliveReadyPromise: Promise<void> | null = null;
let mathliveLoaded = false;

export function ensureMathLiveLoaded(fontsDirectory = '/assets/mathlive/fonts'): Promise<void> {
  if (mathliveLoaded) return Promise.resolve();
  if (!mathliveReadyPromise) {
    mathliveReadyPromise = import('mathlive').then((mod) => {
      const MF = mod.MathfieldElement;
      if (MF) {
        MF.fontsDirectory = fontsDirectory;
        MF.soundsDirectory = null;
      }
      mathliveLoaded = true;
    });
  }
  return mathliveReadyPromise;
}

interface MathFieldInputProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
  status?: '' | 'correct' | 'wrong' | 'warn';
  compact?: boolean;
  onInput?: (val: string) => void;
  onSubmit?: () => void;
}

function getVirtualKeyboard(): any {
  if (typeof window === 'undefined') return null;
  return (window as any).mathVirtualKeyboard ?? null;
}

export default function MathFieldInput({
  value,
  onChange,
  disabled = false,
  placeholder = '',
  status = '',
  compact = false,
  onInput,
  onSubmit
}: MathFieldInputProps) {
  const { mathliveFontsDir } = useQstCapabilities();
  const [ready, setReady] = useState(mathliveLoaded);
  const [loadError, setLoadError] = useState('');
  const [focused, setFocused] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const focusedRef = useRef(false);
  const valueRef = useRef(value);
  const disabledRef = useRef(disabled);
  const onChangeRef = useRef(onChange);
  const onInputRef = useRef(onInput);
  const onSubmitRef = useRef(onSubmit);

  valueRef.current = value;
  disabledRef.current = disabled;
  onChangeRef.current = onChange;
  onInputRef.current = onInput;
  onSubmitRef.current = onSubmit;

  const isKeypadActive = focused && keyboardVisible && !disabled;
  const showPlaceholder = ready && !loadError && Boolean(placeholder) && !(value || '') && !focused;

  function syncKeyboardVisible() {
    const vk = getVirtualKeyboard();
    setKeyboardVisible(Boolean(vk?.visible));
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
    setKeyboardVisible(false);
  }

  function toggleVirtualKeyboard() {
    if (disabled || !mfRef.current) return;
    const vk = getVirtualKeyboard();
    if (!vk) return;

    if (focused && vk.visible) {
      vk.hide();
      setKeyboardVisible(false);
    } else {
      mfRef.current.focus();
      vk.show();
      focusedRef.current = true;
      setFocused(true);
      setKeyboardVisible(true);
    }
  }

  // Load MathLive module once
  useEffect(() => {
    let cancelled = false;
    if (!mathliveLoaded) {
      ensureMathLiveLoaded(mathliveFontsDir)
        .then(() => {
          if (!cancelled) {
            setReady(true);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setLoadError(err?.message || 'Failed to load MathLive.');
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Mount and wire <math-field> custom element once ready
  useEffect(() => {
    if (!ready || loadError || !hostRef.current) return;

    const vk = getVirtualKeyboard();
    const handleVkChange = () => syncKeyboardVisible();
    if (vk && typeof vk.addEventListener === 'function') {
      vk.addEventListener('virtual-keyboard-toggle', handleVkChange);
      vk.addEventListener('geometrychange', handleVkChange);
      syncKeyboardVisible();
    }

    const el = document.createElement('math-field') as MathfieldElement;
    el.className = 'qst-math-field';
    el.mathVirtualKeyboardPolicy = 'manual';
    el.smartMode = false;
    el.smartFence = true;
    el.smartSuperscript = true;
    el.removeExtraneousParentheses = false;
    el.value = valueRef.current || '';
    el.readOnly = disabledRef.current;

    const handleInput = () => {
      const nextVal = el.value;
      if (nextVal !== valueRef.current) {
        onChangeRef.current(nextVal);
      }
      onInputRef.current?.(nextVal);
    };

    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey && !disabledRef.current && onSubmitRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onSubmitRef.current();
      }
    };

    const handleFocus = () => {
      focusedRef.current = true;
      setFocused(true);
      syncKeyboardVisible();
    };

    const handleBlur = () => {
      focusedRef.current = false;
      setFocused(false);
      syncKeyboardVisible();
    };

    el.addEventListener('input', handleInput);
    el.addEventListener('keydown', handleKeydown, true);
    el.addEventListener('focus', handleFocus);
    el.addEventListener('blur', handleBlur);

    const host = hostRef.current;
    host.innerHTML = '';
    host.appendChild(el);
    mfRef.current = el;

    return () => {
      if (focusedRef.current) {
        hideKeyboardIfOpen();
      }
      if (vk && typeof vk.removeEventListener === 'function') {
        vk.removeEventListener('virtual-keyboard-toggle', handleVkChange);
        vk.removeEventListener('geometrychange', handleVkChange);
      }
      el.removeEventListener('input', handleInput);
      el.removeEventListener('keydown', handleKeydown, true);
      el.removeEventListener('focus', handleFocus);
      el.removeEventListener('blur', handleBlur);
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
      mfRef.current = null;
    };
  }, [ready, loadError]);

  // Sync external value changes without disturbing caret when typing
  useEffect(() => {
    const current = value || '';
    if (mfRef.current && mfRef.current.value !== current) {
      mfRef.current.value = current;
    }
  }, [value]);

  // Sync readOnly / disabled state
  useEffect(() => {
    if (mfRef.current) {
      mfRef.current.readOnly = disabled;
      if (disabled && focusedRef.current) {
        hideKeyboardIfOpen();
      }
    }
  }, [disabled]);

  const statusClasses =
    status === 'correct'
      ? 'border-status-success bg-status-success/10'
      : status === 'wrong'
        ? 'border-status-error bg-status-error/10'
        : status === 'warn'
          ? 'border-status-warn bg-card'
          : 'border-border bg-card ' +
            (!disabled ? 'focus-within:border-border-focus focus-within:shadow-[0_0_0_1px_var(--color-border-focus)]' : '');

  return (
    <div
      className={`mathfield-shell flex-1 min-w-0 flex items-stretch border rounded transition-[border-color,background,box-shadow] duration-100 overflow-hidden box-border ${
        compact ? 'is-compact min-h-8' : 'min-h-[38px]'
      } ${disabled ? 'opacity-90' : ''} ${statusClasses}`}
    >
      <div className="flex-1 min-w-0 relative flex items-center">
        {loadError ? (
          <input
            type="text"
            className="w-full box-border bg-transparent border-none px-2 py-1.5 text-xs text-main font-mono outline-none"
            value={value || ''}
            disabled={disabled}
            placeholder={placeholder}
            onChange={(e) => {
              onChange(e.target.value);
              onInput?.(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !disabled && onSubmit) {
                e.preventDefault();
                onSubmit();
              }
            }}
          />
        ) : !ready ? (
          <div className="px-2 py-[7px] text-[11px] text-dim">Loading math editor...</div>
        ) : null}

        <div
          className="w-full min-w-0"
          ref={hostRef}
          style={{ display: ready && !loadError ? 'block' : 'none' }}
        />

        {showPlaceholder && (
          <span
            className={`absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none select-none text-dim leading-none whitespace-nowrap overflow-hidden text-ellipsis ${
              compact ? 'left-[7px] text-[11px]' : 'left-[9px] text-xs'
            }`}
            aria-hidden="true"
          >
            {placeholder}
          </span>
        )}
      </div>

      {ready && !loadError && !disabled && (
        <button
          type="button"
          className={`shrink-0 inline-flex items-center justify-center border-0 border-l border-border cursor-pointer p-0 transition-colors duration-100 hover:text-main hover:bg-card-hover focus-visible:outline-none focus-visible:bg-card-hover focus-visible:text-main ${
            compact ? 'w-7' : 'w-[34px]'
          } ${isKeypadActive ? 'text-main bg-selection' : 'text-dim bg-transparent'}`}
          aria-label="Toggle math keypad"
          aria-pressed={isKeypadActive}
          title={isKeypadActive ? 'Hide math keypad' : 'Show math keypad'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleVirtualKeyboard}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
            <path d="M4.25 6.5h.5M7 6.5h.5M9.75 6.5h.5M12 6.5h-.25" />
            <path d="M4.25 8.75h.5M7 8.75h.5M9.75 8.75h.5M12 8.75h-.25" />
            <path d="M5.25 10.75h5.5" />
          </svg>
        </button>
      )}
    </div>
  );
}
