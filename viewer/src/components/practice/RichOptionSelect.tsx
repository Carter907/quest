import { useEffect, useRef, useState } from 'react';
import { renderMarkdownWithLatex } from '../../markdown';

interface RichOptionSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder?: string;
  disabled?: boolean;
}

export default function RichOptionSelect({
  value,
  onChange,
  options,
  placeholder = 'Select an option...',
  disabled = false
}: RichOptionSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleWindowClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };

    window.addEventListener('click', handleWindowClick);
    window.addEventListener('keydown', handleKeydown);
    return () => {
      window.removeEventListener('click', handleWindowClick);
      window.removeEventListener('keydown', handleKeydown);
    };
  }, [open]);

  function selectOption(opt: string) {
    if (disabled) return;
    onChange(opt);
    setOpen(false);
  }

  return (
    <div className="relative w-full min-w-0" ref={containerRef}>
      <button
        type="button"
        className={`w-full flex items-center justify-between gap-2 bg-card border rounded px-2 py-[5px] text-[11px] text-main text-left cursor-pointer min-h-7 transition-colors duration-100 disabled:opacity-70 disabled:cursor-not-allowed ${
          open ? 'border-border-focus' : 'border-border hover:enabled:border-border-focus'
        }`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
      >
        <span
          className={`flex-1 min-w-0 overflow-hidden text-ellipsis leading-[1.35] qst-inline-md ${
            !value ? 'text-dim' : ''
          }`}
        >
          {value ? (
            <span dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(value, true) }} />
          ) : (
            placeholder
          )}
        </span>
        <span className="text-dim text-[9px] shrink-0">▾</span>
      </button>

      {open && !disabled && (
        <div
          className="absolute top-[calc(100%+3px)] left-0 right-0 max-h-[220px] overflow-y-auto bg-surface border border-border-focus rounded p-[3px] shadow-[0_8px_20px_rgba(0,0,0,0.65)] z-[60] flex flex-col gap-0.5"
          role="listbox"
        >
          {value && (
            <button
              type="button"
              className="w-full text-left bg-transparent border-0 border-b border-border-subtle rounded-none px-2 py-[5px] text-[10px] text-dim cursor-pointer leading-[1.4] mb-px hover:bg-card-hover"
              role="option"
              aria-selected={false}
              onClick={() => selectOption('')}
            >
              {placeholder}
            </button>
          )}
          {options.map((opt) => (
            <button
              key={opt}
              type="button"
              className={`w-full text-left border-none rounded-[3px] px-2 py-[5px] text-[11px] text-main cursor-pointer leading-[1.4] hover:bg-card-hover ${
                opt === value ? 'bg-selection font-semibold' : 'bg-transparent'
              }`}
              role="option"
              aria-selected={opt === value}
              onClick={() => selectOption(opt)}
            >
              <span
                className="qst-inline-md"
                dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(opt, true) }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
