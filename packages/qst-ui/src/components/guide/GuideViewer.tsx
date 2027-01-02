import { useEffect, useRef, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import { opensWithTitle } from '../../guideTitle';
import type { RenderedGuideBlock } from '../../markdown';
import MarkdownView from '../shared/MarkdownView';
import { useReaderLine } from './useReaderLine';
import { useReadingPosition } from './useReadingPosition';

const ROW_GRID = 'grid grid-cols-[32px_1fr] sm:grid-cols-[44px_1fr] gap-2 sm:gap-3 px-1 sm:px-2';
/** Leaves more of a phone's width for the text. The column fits a line number, but not a range. */
const FOCUSED_ROW_GRID =
  'grid grid-cols-[20px_1fr] sm:grid-cols-[44px_1fr] gap-2 sm:gap-3 px-0 sm:px-2';

function HighlightButton({
  label,
  title,
  onClick,
  children
}: {
  label: string;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="w-8 h-7 [@media(hover:none)]:w-10 [@media(hover:none)]:h-9 flex items-center justify-center bg-transparent border-none p-0 text-muted cursor-pointer hover:bg-tint-hover hover:text-main"
      onClick={onClick}
      aria-label={label}
      title={title}
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  );
}

const HighlightChip = observer(function HighlightChip() {
  const studio = useQstStore();

  return (
    <div className="flex justify-end pt-1.5 pr-1">
      <div
        className="inline-flex items-center bg-surface border border-border rounded-[2px]"
        role="group"
        aria-label="Highlighted lines"
      >
        <span className="px-2.5 font-mono text-[11px] text-accent font-medium">
          L{studio.getActiveSegment()}
        </span>
        {studio.notes && (
          <HighlightButton
            label="Add note"
            title="Add a note about these lines"
            onClick={() => studio.notes?.startNew()}
          >
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </HighlightButton>
        )}
        {studio.copyCurrentLink && (
          <HighlightButton
            label="Copy link"
            title="Copy a link to these lines"
            onClick={() => void studio.copyCurrentLink?.()}
          >
            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
          </HighlightButton>
        )}
        <HighlightButton
          label="Clear highlight"
          title="Clear the highlight (Esc)"
          onClick={() => studio.clearLineAnchor()}
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </HighlightButton>
      </div>
    </div>
  );
});

/** A bar beside a block that has notes, which leads to them. It fills the gap between the line numbers and the text. */
const NoteMark = observer(function NoteMark({ blk }: { blk: RenderedGuideBlock }) {
  const { notes } = useQstStore();
  const count = notes?.notesOn(blk.startLine, blk.endLine).length ?? 0;
  if (!notes || count === 0) return null;
  const label = `Show ${count === 1 ? 'the note' : `${count} notes`} on this passage`;
  return (
    <button
      type="button"
      className="group/mark absolute inset-y-0 -left-2 sm:-left-3 w-2 sm:w-3 flex justify-center bg-transparent border-none p-0 cursor-pointer"
      onClick={() => notes.showNotesOn(blk.startLine, blk.endLine)}
      aria-label={label}
      title={label}
    >
      <span className="w-[2px] h-full rounded-[1px] bg-dim transition-colors duration-100 group-hover/mark:bg-accent" />
    </button>
  );
});

export function GuideBlocksList({
  blocks,
  hasActiveSegment,
  focused = false,
  emptyMessage = 'Empty guide body.'
}: {
  blocks: RenderedGuideBlock[];
  hasActiveSegment: boolean;
  /** Shows line numbers only on demand, and highlight controls beside the highlight. */
  focused?: boolean;
  emptyMessage?: string;
}) {
  const studio = useQstStore();

  if (blocks.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-dim italic">
        {emptyMessage}
      </div>
    );
  }

  // A block keeps its element while its content stays the same, so editing one part of a guide doesn't redraw the rest.
  const repeats = new Map<string, number>();
  const keys = blocks.map((blk) => {
    const repeat = repeats.get(blk.html) ?? 0;
    repeats.set(blk.html, repeat + 1);
    return `${repeat}-${blk.html}`;
  });

  const chipIndex = focused
    ? blocks.findIndex(
        (blk, idx) =>
          studio.doesBlockOverlapSelection(blk) &&
          !(idx + 1 < blocks.length && studio.doesBlockOverlapSelection(blocks[idx + 1]))
      )
    : -1;
  const restingNumberClass = focused
    ? 'text-dim opacity-0 [@media(hover:none)]:opacity-45 focus-visible:opacity-100'
    : 'text-dim opacity-45';

  return (
    <div className="max-w-[780px] mx-auto w-full flex flex-col gap-0">
      {blocks.map((blk, idx) => {
        const isSelected = studio.doesBlockOverlapSelection(blk);
        const isPrevSelected =
          isSelected && idx > 0 && studio.doesBlockOverlapSelection(blocks[idx - 1]);
        const isNextSelected =
          isSelected &&
          idx < blocks.length - 1 &&
          studio.doesBlockOverlapSelection(blocks[idx + 1]);
        const isFirst = isSelected && !isPrevSelected;
        const isLast = isSelected && !isNextSelected;
        const isMiddle = isSelected && isPrevSelected && isNextSelected;
        const isSingle = isSelected && !isPrevSelected && !isNextSelected;

        let rowClasses = `group scroll-mt-4 ${focused ? FOCUSED_ROW_GRID : ROW_GRID} items-start transition-[background,opacity,border-color] duration-150 `;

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
          <div key={keys[idx]} className={rowClasses} data-line={blk.startLine}>
            <button
              type="button"
              className={`bg-transparent border-none ${
                focused ? 'px-0 text-[10px] sm:px-1.5 sm:text-[11px]' : 'text-[11px]'
              } font-mono py-0.5 text-right cursor-pointer transition-all duration-100 select-none ${
                isSelected
                  ? 'opacity-100 text-accent font-semibold'
                  : `${restingNumberClass} group-hover:opacity-85 group-hover:text-main hover:!opacity-100 hover:text-main`
              }`}
              onClick={(e) => studio.handleBlockAnchorClick(blk, e)}
              title={`Highlight lines ${blk.startLine}-${blk.endLine} (Shift+click to extend)`}
            >
              {blk.startLine}
              {blk.endLine > blk.startLine && (
                <span className={focused ? 'hidden sm:inline' : ''}>–{blk.endLine}</span>
              )}
            </button>
            <div className="relative min-w-0">
              {focused && <NoteMark blk={blk} />}
              <MarkdownView
                html={blk.html}
                copyCode
                imageDir={studio.selectedGuide?.folder_path ?? ''}
                className="qst-prose min-w-0 leading-[1.6] [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded"
              />
              {idx === chipIndex && <HighlightChip />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface GuideViewerProps {
  /** Reading layout for learners: no header, and line tools that stay hidden until needed. */
  focused?: boolean;
  headerTitleBadge?: ReactNode;
  headerMetaOverride?: ReactNode;
  headerActions?: ReactNode;
  editorSlot?: ReactNode;
  hideLineAnchorPill?: boolean;
  emptySlot?: ReactNode;
  emptyBodyMessage?: string;
  /** Shown after the guide's text, in line with it. */
  endSlot?: ReactNode;
  /** Where the reader was in each guide. The page returns there, and keeps it up to date. */
  readingPositions?: Map<string, number>;
}

const GuideViewer = observer(function GuideViewer({
  focused = false,
  headerTitleBadge,
  headerMetaOverride,
  headerActions,
  editorSlot,
  hideLineAnchorPill = false,
  emptySlot,
  emptyBodyMessage,
  endSlot,
  readingPositions
}: GuideViewerProps) {
  const studio = useQstStore();
  const viewerRef = useRef<HTMLElement | null>(null);

  const startLine = studio.selectedRanges[0]?.start ?? null;

  useEffect(() => {
    if (!editorSlot && viewerRef.current && startLine !== null) {
      const timer = setTimeout(() => {
        const target = viewerRef.current?.querySelector('.block-selected');
        if (target && typeof (target as HTMLElement).scrollIntoView === 'function') {
          (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [startLine, studio.selectedGuideId, Boolean(editorSlot)]);

  const hasActiveSegment = studio.selectedRanges.length > 0;
  const rowGrid = focused ? FOCUSED_ROW_GRID : ROW_GRID;
  const scrollRef = useReadingPosition(
    studio.selectedGuide?.id,
    readingPositions,
    () => studio.layout.readerJumpLine !== null
  );
  useReaderLine(scrollRef, studio.layout, studio.selectedGuide?.id, Boolean(editorSlot));

  return (
    <main className="bg-primary flex flex-col overflow-hidden min-w-0" ref={viewerRef}>
      {studio.selectedGuide ? (
        <>
          {!focused && (
            <div className="px-3 py-2 sm:px-[18px] sm:py-2.5 border-b border-border bg-surface shrink-0">
              <div className="flex justify-between items-center gap-2.5">
                <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                  <h2 className="m-0 font-serif text-[17px] font-semibold tracking-[-0.015em] text-main select-text flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{studio.selectedGuide.id}</span>
                    {headerTitleBadge}
                  </h2>
                  {headerMetaOverride ?? (
                    <>
                      <span className="scope-pill active-scope-pill">{studio.selectedGuide.scope}</span>
                      <span className="font-mono text-[11px] text-dim">
                        {studio.selectedGuide.line_count} lines
                      </span>
                    </>
                  )}

                  {hasActiveSegment && !hideLineAnchorPill && (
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

                <div className="flex items-center gap-1.5 shrink-0">{headerActions}</div>
              </div>
            </div>
          )}

          {editorSlot ?? (
            <div
              // A new element for each guide, so it opens at the top instead of at the last
              // guide's scroll position.
              key={studio.selectedGuide.id}
              ref={scrollRef}
              className={`flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6 ${
                focused ? 'qst-reader' : ''
              }`}
            >
              {focused && !opensWithTitle(studio.selectedGuide.body, studio.selectedGuide.id) && (
                <div className={`max-w-[780px] mx-auto w-full ${rowGrid}`}>
                  <div className="qst-prose col-start-2 min-w-0">
                    <h1>{studio.selectedGuide.id}</h1>
                  </div>
                </div>
              )}
              <GuideBlocksList
                focused={focused}
                blocks={studio.guideRenderedBlocks}
                hasActiveSegment={hasActiveSegment}
                emptyMessage={emptyBodyMessage}
              />
              {endSlot && (
                <div className={`max-w-[780px] mx-auto w-full ${rowGrid}`}>
                  <div className="col-start-2 min-w-0">{endSlot}</div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        emptySlot ?? (
          <div className="flex-1 flex items-center justify-center text-dim text-xs">
            Select a guide from the navigator to begin studying.
          </div>
        )
      )}
    </main>
  );
});

export default GuideViewer;
