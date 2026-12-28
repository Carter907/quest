import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import { addCopyButtons, renderMarkdownWithLatex } from '../../markdown';
import { useImageRewriter } from './ImageSourceDir';
import { renderMermaidSvg } from '../../mermaidRenderer';

interface MarkdownViewProps {
  /** Raw Markdown/LaTeX source string to render. Ignored when `html` is provided. */
  source?: string;
  /** Pre-rendered HTML (e.g. from `parseMarkdownBlocksWithLines`). */
  html?: string;
  inlineOnly?: boolean;
  className?: string;
  as?: 'div' | 'span';
  /** Workspace-relative folder that images resolve against. Defaults to the enclosing `ImageSourceDir`. */
  imageDir?: string;
  /** Adds a copy button to each code block. Leave off where the content sits inside a control. */
  copyCode?: boolean;
}

const copyResetTimers = new WeakMap<HTMLElement, number>();

function showCopyResult(button: HTMLElement, message: string, duration: number) {
  const status = button.parentElement?.querySelector('[role="status"]');
  window.clearTimeout(copyResetTimers.get(button));
  button.textContent = message;
  button.dataset.active = 'true';
  if (status) status.textContent = message;
  copyResetTimers.set(
    button,
    window.setTimeout(() => {
      button.textContent = 'Copy';
      delete button.dataset.active;
      if (status) status.textContent = '';
    }, duration)
  );
}

async function copyCodeBlock(button: HTMLElement) {
  const code = button.parentElement?.querySelector('pre > code');
  if (!code) return;

  try {
    await navigator.clipboard.writeText((code.textContent ?? '').replace(/\n$/, ''));
    showCopyResult(button, 'Copied', 1500);
  } catch {
    // The clipboard is missing on plain HTTP and can be refused elsewhere, so set up a manual copy.
    window.getSelection()?.selectAllChildren(code);
    const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd+C' : 'Ctrl+C';
    showCopyResult(button, `Press ${shortcut}`, 4000);
  }
}

function handleCopyClick(e: ReactMouseEvent<HTMLElement>) {
  const button = (e.target as HTMLElement).closest<HTMLElement>('.qst-code-copy');
  if (button) void copyCodeBlock(button);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function MermaidLightbox({
  svg,
  onClose
}: {
  svg: string;
  onClose: () => void;
}) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
      } else if (e.key === '0') {
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: 'var(--color-scrim-strong)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Expanded Mermaid diagram"
    >
      <div
        className="flex flex-col w-full max-w-[92vw] max-h-[90vh] bg-surface border border-border rounded-lg overflow-hidden"
        style={{ boxShadow: 'var(--shadow-drawer)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border bg-card">
          <span className="text-xs font-semibold text-main">Diagram Preview</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
              title="Zoom out (-)"
            >
              −
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm min-w-[52px]"
              onClick={() => setZoom(1)}
              title="Reset zoom (0)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
              title="Zoom in (+)"
            >
              +
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm ml-1"
              onClick={onClose}
              title="Close (Esc)"
            >
              Close
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-auto p-6 bg-primary flex">
          <div
            className="m-auto [&_svg]:max-w-none [&_svg]:h-auto"
            style={{ zoom }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        </div>
      </div>
    </div>,
    document.body
  );
}

const MarkdownView = observer(function MarkdownView({
  source,
  html,
  inlineOnly = false,
  className = '',
  as = 'div',
  imageDir,
  copyCode = false
}: MarkdownViewProps) {
  const studio = useQstStore();
  const containerRef = useRef<HTMLDivElement | HTMLSpanElement | null>(null);
  const [lightboxSvg, setLightboxSvg] = useState<string | null>(null);
  const theme = studio.layout.theme;
  const rewriteImages = useImageRewriter(imageDir);

  const renderedHtml = useMemo(() => {
    const rendered = rewriteImages(html ?? renderMarkdownWithLatex(source ?? '', inlineOnly));
    return copyCode ? addCopyButtons(rendered) : rendered;
  }, [html, source, inlineOnly, rewriteImages, copyCode]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;

    const blocks = Array.from(
      root.querySelectorAll<HTMLElement>('.qst-mermaid-block[data-mermaid-source]')
    );
    if (blocks.length === 0) return;

    let cancelled = false;
    const cleanups: Array<() => void> = [];

    for (const block of blocks) {
      const encoded = block.dataset.mermaidSource || '';
      let diagramSource = '';
      try {
        diagramSource = decodeURIComponent(encoded);
      } catch {
        diagramSource = encoded;
      }

      if (!diagramSource.trim()) continue;

      void renderMermaidSvg(diagramSource, theme)
        .then((svg) => {
          if (cancelled || !block.isConnected) return;

          block.classList.remove('qst-mermaid-error');
          block.classList.add('is-rendered');
          block.setAttribute('role', 'button');
          block.setAttribute('tabindex', '0');
          block.setAttribute('title', 'Click to expand diagram');
          block.innerHTML = `<span class="qst-mermaid-expand-hint">Click to expand</span>${svg}`;

          const openLightbox = (e: Event) => {
            e.stopPropagation();
            setLightboxSvg(svg);
          };
          const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openLightbox(e);
            }
          };

          block.addEventListener('click', openLightbox);
          block.addEventListener('keydown', onKeyDown);
          cleanups.push(() => {
            block.removeEventListener('click', openLightbox);
            block.removeEventListener('keydown', onKeyDown);
          });
        })
        .catch((err: unknown) => {
          if (cancelled || !block.isConnected) return;

          const message =
            err instanceof Error ? err.message : 'Unable to render Mermaid diagram';
          block.classList.remove('is-rendered');
          block.classList.add('qst-mermaid-error');
          block.removeAttribute('role');
          block.removeAttribute('tabindex');
          block.removeAttribute('title');
          block.innerHTML =
            `<div class="qst-mermaid-error-banner">Mermaid diagram error: ${escapeHtml(message)}</div>` +
            `<pre><code>${escapeHtml(diagramSource)}</code></pre>`;
        });
    }

    return () => {
      cancelled = true;
      for (const fn of cleanups) {
        fn();
      }
    };
  }, [renderedHtml, theme]);

  if (as === 'span') {
    return (
      <>
        <span
          ref={containerRef as React.RefObject<HTMLSpanElement>}
          className={className}
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
        {lightboxSvg && (
          <MermaidLightbox svg={lightboxSvg} onClose={() => setLightboxSvg(null)} />
        )}
      </>
    );
  }

  return (
    <>
      <div
        ref={containerRef as React.RefObject<HTMLDivElement>}
        className={className}
        onClick={copyCode ? handleCopyClick : undefined}
        dangerouslySetInnerHTML={{ __html: renderedHtml }}
      />
      {lightboxSvg && (
        <MermaidLightbox svg={lightboxSvg} onClose={() => setLightboxSvg(null)} />
      )}
    </>
  );
});

export default MarkdownView;
