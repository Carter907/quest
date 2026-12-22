import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { parseMarkdownBlocksWithLines, type RenderedGuideBlock } from '../../markdown';
import {
  countDraftBodyLines,
  getGuideFrontmatterStatus
} from '../../stores/guideEditorHelpers';
import MarkdownView from '../shared/MarkdownView';

const GuideEditor = lazy(() => import('./GuideEditor'));

const GuideBlocksList = observer(function GuideBlocksList({
  blocks,
  hasActiveSegment
}: {
  blocks: RenderedGuideBlock[];
  hasActiveSegment: boolean;
}) {
  if (blocks.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-dim italic">
        Empty guide body. Click Edit to write content.
      </div>
    );
  }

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
  );
});

const GuideViewer = observer(function GuideViewer() {
  const viewerRef = useRef<HTMLElement | null>(null);
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const [showOverflow, setShowOverflow] = useState(false);
  const [editorScrollLine, setEditorScrollLine] = useState<number | null>(null);

  const startLine = studio.startLine;
  const isEditing = studio.editor.isGuideEditing;
  const draft = studio.editor.guideDraft;
  const isDirty = studio.editor.isGuideDraftDirty;

  useEffect(() => {
    if (!showOverflow) return;
    const onPointerDown = (e: MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setShowOverflow(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showOverflow]);

  useEffect(() => {
    if (!isEditing && viewerRef.current && startLine !== null) {
      const timer = setTimeout(() => {
        const target = viewerRef.current?.querySelector('.block-selected');
        if (target && typeof (target as HTMLElement).scrollIntoView === 'function') {
          (target as HTMLElement).scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [startLine, studio.selectedGuideId, isEditing]);

  const splitBlocks = useMemo(() => {
    if (!isEditing || !draft || !draft.splitPreview || draft.rawMode) {
      return [];
    }
    return parseMarkdownBlocksWithLines(draft.body || '');
  }, [isEditing, draft?.splitPreview, draft?.rawMode, draft?.body]);

  const hasActiveSegment = studio.startLine !== null;
  const selectedGuide = studio.selectedGuide;
  const fmStatus = getGuideFrontmatterStatus(selectedGuide);
  const displayScope = isEditing && draft ? draft.scope : selectedGuide?.scope || '';
  const displayLineCount =
    isEditing && draft && !draft.rawMode
      ? countDraftBodyLines(draft.body)
      : selectedGuide?.line_count || 0;

  return (
    <main className="bg-primary flex flex-col overflow-hidden min-w-0" ref={viewerRef}>
      {studio.selectedGuide ? (
        <>
          {/* Minimal Header */}
          <div className="px-3 py-2 sm:px-[18px] sm:py-2.5 border-b border-border bg-surface shrink-0">
            <div className="flex justify-between items-center gap-2.5">
              <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                <h2 className="m-0 font-serif text-[17px] font-semibold tracking-[-0.015em] text-main select-text flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{studio.selectedGuide.id}</span>
                  {isDirty && (
                    <span
                      className="inline-block w-2 h-2 rounded-full bg-accent shrink-0"
                      title="Unsaved changes"
                    />
                  )}
                </h2>
                {fmStatus === 'parse_error' ? (
                  <span
                    className="scope-pill border-status-error/45 bg-status-error/10 text-status-error"
                    title={selectedGuide?.parse_error}
                  >
                    invalid yaml
                  </span>
                ) : displayScope ? (
                  <span className="scope-pill active-scope-pill">{displayScope}</span>
                ) : (
                  <span className="scope-pill border-status-warn/45 bg-status-warn/10 text-status-warn">
                    {fmStatus === 'missing_frontmatter' ? 'no frontmatter' : 'no scope'}
                  </span>
                )}
                {isEditing && draft?.rawMode ? (
                  <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.4px] px-1.5 py-0.5 rounded-[2px] bg-accent-secondary/15 border border-accent-secondary/35 text-accent-secondary">
                    Raw File
                  </span>
                ) : (
                  <>
                    {isEditing && (
                      <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.4px] px-1.5 py-0.5 rounded-[2px] bg-accent-secondary/15 border border-accent-secondary/35 text-accent-secondary">
                        Editing
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-dim">{displayLineCount} lines</span>
                  </>
                )}

                {hasActiveSegment && !(isEditing && draft?.rawMode) && (
                  <div className="inline-flex items-center gap-1.5 bg-selection border-b border-accent px-2 py-0.5 font-mono text-[11px] text-accent font-medium">
                    <span>L{studio.getActiveSegment()}</span>
                    <button
                      type="button"
                      className="bg-transparent border-0 border-b border-transparent text-muted text-[10.5px] cursor-pointer px-0.5 hover:text-accent hover:border-b-accent"
                      onClick={() => {
                        studio.startLine = null;
                        studio.endLine = null;
                      }}
                      title="Reset line selection"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {/* Minimal Right Action Cluster */}
              <div className="flex items-center gap-1.5 shrink-0">
                {isEditing && draft ? (
                  <>
                    {!draft.rawMode && (
                      <button
                        type="button"
                        className={`btn btn-secondary btn-sm ${
                          draft.splitPreview ? 'btn-active-toggle' : ''
                        }`}
                        onClick={() => studio.editor.toggleGuideSplitPreview()}
                        title="Toggle side-by-side live preview"
                      >
                        Split
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => studio.editor.exitGuideEditMode(false)}
                      disabled={draft.saving}
                      title={isDirty ? 'Discard or save changes' : 'Return to Read mode'}
                    >
                      {isDirty ? 'Cancel' : 'Done'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void studio.editor.saveGuideDraft()}
                      disabled={!isDirty || draft.saving}
                      title="Save guide (Ctrl+S)"
                    >
                      {draft.saving ? 'Saving…' : 'Save'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => studio.editor.startEditingGuide()}
                    title="Edit guide Markdown and metadata"
                  >
                    Edit
                  </button>
                )}

                {/* Overflow Menu */}
                <div className="relative" ref={overflowRef}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm px-2"
                    onClick={() => setShowOverflow((v) => !v)}
                    aria-label="More guide actions"
                    title="More actions"
                  >
                    ⋯
                  </button>

                  {showOverflow && (
                    <div className="absolute right-0 top-8 w-48 bg-surface border border-border rounded-[2px] p-1 shadow-[var(--shadow-popover)] z-50 flex flex-col gap-0.5">
                      {isEditing && draft ? (
                        <button
                          type="button"
                          className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover disabled:opacity-45 disabled:cursor-not-allowed"
                          disabled={Boolean(draft.rawMode && selectedGuide?.parse_error)}
                          title={
                            draft.rawMode && selectedGuide?.parse_error
                              ? 'Fix YAML frontmatter syntax and save before switching to Structured Editor'
                              : undefined
                          }
                          onClick={() => {
                            setShowOverflow(false);
                            studio.editor.toggleGuideRawMode();
                          }}
                        >
                          {draft.rawMode ? 'Switch to Structured Editor' : 'Edit Raw File (YAML + Body)'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
                          onClick={() => {
                            setShowOverflow(false);
                            studio.editor.startEditingGuide({ rawMode: true });
                          }}
                        >
                          Edit Raw File
                        </button>
                      )}
                      <button
                        type="button"
                        className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-muted hover:bg-card-hover hover:text-main"
                        onClick={() => {
                          setShowOverflow(false);
                          void studio.refreshWorkspace(
                            { graph: true, items: true, quizzes: true, curriculums: true },
                            false
                          );
                        }}
                      >
                        Reload from Disk
                      </button>
                      {!isEditing && studio.selectedGuide && (
                        <>
                          <div className="h-px bg-border my-0.5" />
                          <button
                            type="button"
                            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
                            onClick={() => {
                              const id = studio.selectedGuide!.id;
                              setShowOverflow(false);
                              studio.openRenameGuideModal(id);
                            }}
                          >
                            Rename…
                          </button>
                          <button
                            type="button"
                            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-main hover:bg-card-hover"
                            onClick={() => {
                              const id = studio.selectedGuide!.id;
                              setShowOverflow(false);
                              studio.openMoveGuideModal(id);
                            }}
                          >
                            Move to Folder…
                          </button>
                          <button
                            type="button"
                            className="w-full text-left bg-transparent border-none px-2.5 py-1.5 rounded-[3px] text-xs text-danger hover:bg-card-hover"
                            onClick={() => {
                              const id = studio.selectedGuide!.id;
                              setShowOverflow(false);
                              studio.openDeleteGuideModal(id);
                            }}
                          >
                            Delete…
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Frontmatter Recovery Banner (Malformed YAML or Missing Frontmatter / Scope) */}
          {fmStatus === 'parse_error' &&
            selectedGuide?.parse_error &&
            !(isEditing && draft && (draft.blockingIssues.length > 0 || Boolean(draft.errorMessage))) && (
              <div className="px-4 py-2 bg-status-error/10 border-b border-status-error/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
                <div className="min-w-0 flex-1 text-status-error leading-[1.4]">
                  <span className="font-semibold mr-1.5">Frontmatter parse error:</span>
                  <span className="break-words">{selectedGuide.parse_error}</span>
                </div>
                {!isEditing && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm h-6 text-[11px] shrink-0"
                    onClick={() => studio.editor.startEditingGuide({ rawMode: true })}
                  >
                    Fix in Raw Editor
                  </button>
                )}
              </div>
            )}

          {(fmStatus === 'missing_frontmatter' || fmStatus === 'missing_scope') &&
            (!isEditing ? (
              <div className="px-4 py-2 bg-status-warn/10 border-b border-status-warn/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
                <span className="text-status-warn font-medium">
                  {fmStatus === 'missing_frontmatter'
                    ? 'This guide has no YAML frontmatter yet.'
                    : 'This guide is missing a frontmatter scope.'}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm h-6 text-[11px] shrink-0"
                  onClick={() => studio.editor.initializeGuideFrontmatter()}
                >
                  {fmStatus === 'missing_frontmatter' ? 'Initialize Frontmatter' : 'Set Scope'}
                </button>
              </div>
            ) : draft && !draft.rawMode && !draft.scope ? (
              <div className="px-4 py-1.5 bg-status-warn/10 border-b border-status-warn/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
                <span className="text-status-warn">
                  Select a scope in <span className="font-semibold">Details</span> and press{' '}
                  <span className="font-semibold">Save</span> to write YAML frontmatter.
                </span>
                {!studio.layout.rightPaneOpen && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm h-6 text-[11px] shrink-0"
                    onClick={() => {
                      studio.layout.rightPaneOpen = true;
                      studio.layout.activeRightTab = 'inspector';
                    }}
                  >
                    Open Details
                  </button>
                )}
              </div>
            ) : null)}

          {/* External Modification Conflict Banner */}
          {isEditing && draft?.externalConflict && (
            <div className="px-4 py-2 bg-status-warn/10 border-b border-status-warn/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
              <span className="text-status-warn font-medium">
                This guide was modified externally on disk while you have unsaved edits.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm h-6 text-[11px]"
                  onClick={() => void studio.editor.reloadGuideDraftFromDisk()}
                >
                  Reload from Disk
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm h-6 text-[11px]"
                  onClick={() => studio.editor.keepLocalGuideDraft()}
                >
                  Keep Local Edits
                </button>
              </div>
            </div>
          )}

          {/* Inline Blocking Validation Error Strip */}
          {isEditing &&
            draft &&
            (draft.blockingIssues.length > 0 || Boolean(draft.errorMessage)) && (
              <div className="px-4 py-2 bg-status-error/10 border-b border-status-error/30 text-xs text-status-error max-h-32 overflow-y-auto shrink-0">
                <div className="flex justify-between items-center mb-1">
                  <span className="font-semibold">
                    Save blocked by {draft.blockingIssues.length || 1} validation error
                    {draft.blockingIssues.length === 1 || (!draft.blockingIssues.length && draft.errorMessage)
                      ? ''
                      : 's'}
                  </span>
                  <button
                    type="button"
                    className="bg-transparent border-none text-status-error/80 hover:text-status-error text-[11px] p-0"
                    onClick={() => studio.editor.clearGuideDraftErrors()}
                  >
                    Dismiss
                  </button>
                </div>
                {draft.errorMessage && <div>{draft.errorMessage}</div>}
                {draft.blockingIssues.length > 0 && (
                  <ul className="m-0 pl-4 flex flex-col gap-0.5">
                    {draft.blockingIssues.map((iss, idx) => (
                      <li key={`${iss.code}-${idx}`} className="leading-[1.4]">
                        {iss.guide_id && iss.guide_id !== draft.guideId && (
                          <span className="font-mono font-semibold mr-1">[{iss.guide_id}]</span>
                        )}
                        <span>{iss.message}</span>
                        {iss.line && iss.line > 0 && (!iss.guide_id || iss.guide_id === draft.guideId) ? (
                          <button
                            type="button"
                            className="ml-1.5 bg-transparent border-none text-status-error underline font-mono text-[10.5px] p-0 cursor-pointer"
                            onClick={() => {
                              setEditorScrollLine(null);
                              setTimeout(() => setEditorScrollLine(iss.line || null), 0);
                            }}
                          >
                            L{iss.line}
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

          {/* Main Content Area: Read vs Edit vs Split */}
          {isEditing && draft ? (
            draft.splitPreview && !draft.rawMode ? (
              <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-2 divide-y xl:divide-y-0 xl:divide-x divide-border overflow-hidden">
                <div className="min-h-0 min-w-0 h-full overflow-hidden">
                  <Suspense
                    fallback={
                      <div className="h-full flex items-center justify-center text-xs text-muted">
                        Loading editor…
                      </div>
                    }
                  >
                    <GuideEditor
                      key={`${draft.guideId}-structured`}
                      value={draft.body}
                      onChange={(next) => studio.editor.updateGuideDraftBody(next)}
                      theme={studio.layout.theme}
                      enableLineAnchor={true}
                      activeStartLine={studio.startLine}
                      activeEndLine={studio.endLine}
                      onLineRangeSelect={(s, e) => studio.setActiveLineRange(s, e)}
                      onSaveShortcut={() => void studio.editor.saveGuideDraft()}
                      scrollToLine={editorScrollLine}
                    />
                  </Suspense>
                </div>
                <div className="min-h-0 min-w-0 h-full overflow-y-auto px-4 py-5 bg-primary">
                  <GuideBlocksList blocks={splitBlocks} hasActiveSegment={hasActiveSegment} />
                </div>
              </div>
            ) : (
              <div className="flex-1 min-h-0 overflow-hidden">
                <Suspense
                  fallback={
                    <div className="h-full flex items-center justify-center text-xs text-muted">
                      Loading editor…
                    </div>
                  }
                >
                  <GuideEditor
                    key={`${draft.guideId}-${draft.rawMode ? 'raw' : 'structured'}`}
                    value={draft.rawMode ? draft.rawContent : draft.body}
                    onChange={(next) => {
                      if (draft.rawMode) {
                        studio.editor.updateGuideDraftRawContent(next);
                      } else {
                        studio.editor.updateGuideDraftBody(next);
                      }
                    }}
                    theme={studio.layout.theme}
                    enableLineAnchor={!draft.rawMode}
                    activeStartLine={studio.startLine}
                    activeEndLine={studio.endLine}
                    onLineRangeSelect={(s, e) => studio.setActiveLineRange(s, e)}
                    onSaveShortcut={() => void studio.editor.saveGuideDraft()}
                    scrollToLine={editorScrollLine}
                  />
                </Suspense>
              </div>
            )
          ) : (
            <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
              <GuideBlocksList
                blocks={studio.guideRenderedBlocks}
                hasActiveSegment={hasActiveSegment}
              />
            </div>
          )}
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-dim text-xs p-6 text-center">
          <span>
            {studio.graph && studio.graph.guides.length === 0
              ? 'This knowledge graph has no guides yet.'
              : 'Select a guide from the navigator to begin studying.'}
          </span>
          {studio.graph && studio.graph.guides.length === 0 && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => studio.openNewGuideModal()}
            >
              + Create First Guide
            </button>
          )}
        </div>
      )}
    </main>
  );
});

export default GuideViewer;
