import { lazy, Suspense, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { observer } from 'mobx-react-lite';
import BaseGuideViewer, { GuideBlocksList } from '@qst/ui/components/guide/GuideViewer';
import { parseMarkdownBlocksWithLines } from '@qst/ui/markdown';
import { studio } from '../../state';
import {
  countDraftBodyLines,
  getGuideFrontmatterStatus
} from '../../stores/guideEditorHelpers';

const GuideEditor = lazy(() => import('./GuideEditor'));

/** Stops a button from taking focus, which would save automatically before its click. */
const keepEditorFocus = (e: MouseEvent) => e.preventDefault();

const GuideViewer = observer(function GuideViewer() {
  const overflowRef = useRef<HTMLDivElement | null>(null);
  const [showOverflow, setShowOverflow] = useState(false);
  const [editorScrollLine, setEditorScrollLine] = useState<number | null>(null);

  const isEditing = studio.editor.isGuideEditing;
  const draft = studio.editor.guideDraft;
  const isDirty = studio.editor.isGuideDraftDirty;
  const selectedGuide = studio.selectedGuide;

  useEffect(() => {
    if (!showOverflow) return;
    const onPointerDown = (e: globalThis.MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setShowOverflow(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showOverflow]);

  const splitBlocks = useMemo(() => {
    if (!isEditing || !draft || !draft.splitPreview || draft.rawMode) {
      return [];
    }
    return parseMarkdownBlocksWithLines(draft.body || '');
  }, [isEditing, draft?.splitPreview, draft?.rawMode, draft?.body]);

  const hasActiveSegment = studio.selectedRanges.length > 0;
  const fmStatus = getGuideFrontmatterStatus(selectedGuide);
  const displayScope = isEditing && draft ? draft.scope : selectedGuide?.scope || '';
  const displayLineCount =
    isEditing && draft && !draft.rawMode
      ? countDraftBodyLines(draft.body)
      : selectedGuide?.line_count || 0;

  const setActiveLineRange = (s: number, e: number) => {
    studio.selectLines([{ start: s, end: e }]);
  };

  const editorBody =
    isEditing && draft ? (
      <>
        {fmStatus === 'parse_error' &&
          selectedGuide?.parse_error &&
          draft.blockingIssues.length === 0 &&
          !draft.errorMessage && (
            <div className="px-4 py-2 bg-status-error/10 border-b border-status-error/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
              <div className="min-w-0 flex-1 text-status-error leading-[1.4]">
                <span className="font-semibold mr-1.5">Frontmatter parse error:</span>
                <span className="break-words">{selectedGuide.parse_error}</span>
              </div>
            </div>
          )}

        {(fmStatus === 'missing_frontmatter' || fmStatus === 'missing_scope') &&
          !draft.rawMode &&
          !draft.scope && (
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
          )}

        {draft.externalConflict && (
          <div className="px-4 py-2 bg-status-warn/10 border-b border-status-warn/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
            <span className="text-status-warn font-medium">
              This guide was modified externally on disk. Your edits won’t be saved until you choose a version.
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

        {(draft.blockingIssues.length > 0 || Boolean(draft.errorMessage)) && (
          <div className="px-4 py-2 bg-status-error/10 border-b border-status-error/30 text-xs text-status-error max-h-32 overflow-y-auto shrink-0">
            <div className="flex justify-between items-center mb-1">
              <span className="font-semibold">
                Save blocked by {draft.blockingIssues.length || 1} validation error
                {draft.blockingIssues.length === 1 ||
                (!draft.blockingIssues.length && draft.errorMessage)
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
                    {iss.line &&
                    iss.line > 0 &&
                    (!iss.guide_id || iss.guide_id === draft.guideId) ? (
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

        {draft.splitPreview && !draft.rawMode ? (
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
                  activeStartLine={studio.selectedRanges[0]?.start ?? null}
                  activeEndLine={studio.selectedRanges.at(-1)?.end ?? null}
                  onLineRangeSelect={setActiveLineRange}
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
                activeStartLine={studio.selectedRanges[0]?.start ?? null}
                activeEndLine={studio.selectedRanges.at(-1)?.end ?? null}
                onLineRangeSelect={setActiveLineRange}
                scrollToLine={editorScrollLine}
              />
            </Suspense>
          </div>
        )}
      </>
    ) : !isEditing &&
      (fmStatus === 'parse_error' ||
        fmStatus === 'missing_frontmatter' ||
        fmStatus === 'missing_scope') ? (
      <>
        {fmStatus === 'parse_error' && selectedGuide?.parse_error && (
          <div className="px-4 py-2 bg-status-error/10 border-b border-status-error/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
            <div className="min-w-0 flex-1 text-status-error leading-[1.4]">
              <span className="font-semibold mr-1.5">Frontmatter parse error:</span>
              <span className="break-words">{selectedGuide.parse_error}</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm h-6 text-[11px] shrink-0"
              onClick={() => studio.editor.startEditingGuide({ rawMode: true })}
            >
              Fix in Raw Editor
            </button>
          </div>
        )}
        {(fmStatus === 'missing_frontmatter' || fmStatus === 'missing_scope') && (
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
        )}
        <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6 sm:py-6">
          <GuideBlocksList
            blocks={studio.guideRenderedBlocks}
            hasActiveSegment={hasActiveSegment}
            emptyMessage="Empty guide body. Click Edit to write content."
          />
        </div>
      </>
    ) : undefined;

  return (
    <BaseGuideViewer
      headerTitleBadge={
        isDirty ? (
          <span
            className="inline-block w-2 h-2 rounded-full bg-accent shrink-0"
            title="Unsaved changes"
          />
        ) : undefined
      }
      headerMetaOverride={
        <>
          {fmStatus === 'parse_error' ? (
            <span className="scope-pill text-status-error" title={selectedGuide?.parse_error}>
              invalid yaml
            </span>
          ) : displayScope ? (
            <span className="scope-pill active-scope-pill">{displayScope}</span>
          ) : (
            <span className="scope-pill text-status-warn">
              {fmStatus === 'missing_frontmatter' ? 'no frontmatter' : 'no scope'}
            </span>
          )}
          {isEditing && draft?.rawMode ? (
            <span className="font-mono text-[10px] uppercase tracking-[0.07em] text-muted">
              raw file
            </span>
          ) : (
            <span className="font-mono text-[11px] text-dim">{displayLineCount} lines</span>
          )}
        </>
      }
      hideLineAnchorPill={Boolean(isEditing && draft?.rawMode)}
      headerActions={
        <>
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
                onMouseDown={keepEditorFocus}
                onClick={() => void studio.editor.revertGuideDraft()}
                disabled={!studio.editor.canRevertGuideDraft}
                title="Restore the version from when you started editing"
              >
                Revert
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => studio.editor.exitGuideEditMode(false)}
                title="Return to Read mode (Ctrl+E)"
              >
                Done
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onMouseDown={keepEditorFocus}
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
        </>
      }
      editorSlot={editorBody}
      emptyBodyMessage="Empty guide body. Click Edit to write content."
      emptySlot={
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
      }
    />
  );
});

export default GuideViewer;
