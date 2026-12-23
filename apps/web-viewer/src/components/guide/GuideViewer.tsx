import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import MarkdownView from '../shared/MarkdownView';

const GuideViewer = observer(function GuideViewer() {
  const viewerRef = useRef<HTMLElement | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const startLine = studio.startLine;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (viewerRef.current && startLine !== null) {
      const timer = setTimeout(() => {
        const target = viewerRef.current?.querySelector('.block-selected');
        if (target && typeof (target as HTMLElement).scrollIntoView === 'function') {
          (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [startLine, studio.selectedGuideId]);

  async function handleCopyLink() {
    const ok = await studio.copyCurrentLink();
    if (ok) {
      setCopiedLink(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedLink(false);
        copyTimerRef.current = null;
      }, 1600);
    }
  }

  const hasActiveSegment = studio.startLine !== null;

  return (
    <main className="bg-primary flex flex-col overflow-hidden min-w-0" ref={viewerRef}>
      {studio.selectedGuide ? (
        <>
          <div className="px-3 py-2 sm:px-[18px] sm:py-2.5 border-b border-border bg-surface shrink-0">
            <div className="flex justify-between items-center gap-2.5">
              <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                <h2 className="m-0 font-serif text-[17px] font-semibold tracking-[-0.015em] text-main select-text">
                  {studio.selectedGuide.id}
                </h2>
                <span className="scope-pill active-scope-pill">{studio.selectedGuide.scope}</span>
                <span className="font-mono text-[11px] text-dim">
                  {studio.selectedGuide.line_count} lines
                </span>

                {hasActiveSegment && (
                  <div className="inline-flex items-center gap-1.5 bg-selection border-b border-accent px-2 py-0.5 font-mono text-[11px] text-accent font-medium">
                    <span>L{studio.getActiveSegment()}</span>
                    <button
                      type="button"
                      className="bg-transparent border-0 border-b border-transparent text-muted text-[10.5px] cursor-pointer px-0.5 hover:text-accent hover:border-b-accent"
                      onClick={() => studio.clearLineAnchor()}
                      title="Clear line highlight"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => void handleCopyLink()}
                  title="Copy shareable link to this guide (including highlighted lines)"
                >
                  {copiedLink ? 'Copied!' : 'Copy Link'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
            <div className="max-w-[780px] mx-auto w-full flex flex-col gap-0">
              {studio.guideRenderedBlocks.map((blk, idx) => {
              const isSelected = studio.doesBlockOverlapSelection(blk);
              const isPrevSelected =
                isSelected &&
                idx > 0 &&
                studio.doesBlockOverlapSelection(studio.guideRenderedBlocks[idx - 1]);
              const isNextSelected =
                isSelected &&
                idx < studio.guideRenderedBlocks.length - 1 &&
                studio.doesBlockOverlapSelection(studio.guideRenderedBlocks[idx + 1]);
              const isFirst = isSelected && !isPrevSelected;
              const isLast = isSelected && !isNextSelected;
              const isMiddle = isSelected && isPrevSelected && isNextSelected;
              const isSingle = isSelected && !isPrevSelected && !isNextSelected;

              let rowClasses =
                'group grid grid-cols-[32px_1fr] sm:grid-cols-[44px_1fr] gap-2 sm:gap-3 items-start px-1 sm:px-2 transition-[background,opacity,border-color] duration-150 ';

              if (isSelected) {
                rowClasses +=
                  'block-selected bg-selection border-l-[3px] border-l-accent border-r border-r-border opacity-100 ';
                if (isSingle) {
                  rowClasses +=
                    'border-t border-t-border border-b border-b-border rounded-r-[2px] py-2 mt-1.5 mb-2';
                } else if (isFirst) {
                  rowClasses +=
                    'border-t border-t-border border-b-0 rounded-tr-[2px] pt-2 pb-[5px] mt-1.5 mb-0';
                } else if (isLast) {
                  rowClasses +=
                    'border-t-0 border-b border-b-border rounded-br-[2px] pt-[5px] pb-2 mt-0 mb-2';
                } else if (isMiddle) {
                  rowClasses += 'border-y-0 rounded-none py-1 my-0';
                }
              } else {
                rowClasses +=
                  'py-1 mb-1 rounded-none border border-transparent hover:bg-tint ' +
                  (hasActiveSegment ? 'opacity-65 hover:opacity-100' : '');
              }

              return (
                <div key={`${blk.startLine}-${blk.endLine}-${idx}`} className={rowClasses}>
                  <button
                    type="button"
                    className={`bg-transparent border-none text-[11px] font-mono py-0.5 text-right cursor-pointer transition-all duration-100 select-none ${
                      isSelected
                        ? 'opacity-100 text-accent font-semibold'
                        : 'text-dim opacity-45 group-hover:opacity-85 group-hover:text-main hover:!opacity-100 hover:text-main'
                    }`}
                    onClick={(e) => studio.handleBlockAnchorClick(blk, e)}
                    title={`Highlight lines ${blk.startLine}-${blk.endLine} (Shift+click to extend)`}
                  >
                    {blk.startLine}
                    {blk.endLine > blk.startLine ? `–${blk.endLine}` : ''}
                  </button>
                  <MarkdownView
                    html={blk.html}
                    className="qst-prose min-w-0 leading-[1.6] [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded"
                  />
                </div>
              );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="flex-1 flex items-center justify-center text-dim text-xs">
          Select a guide from the navigator to begin studying.
        </div>
      )}
    </main>
  );
});

export default GuideViewer;
