import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import type { graph, workspace } from '../../models';
import { segmentLabel } from '@qst/ui/stores/segments';

const NEW_FOLDER_SENTINEL = '__NEW_FOLDER__';

function ImpactPreviewList({
  preview,
  mode,
  unlink = true
}: {
  preview: workspace.ImpactPreviewDTO;
  mode: 'rename' | 'delete';
  unlink?: boolean;
}) {
  const prereqs = preview.referencing_prereq_guides || [];
  const parents = preview.referencing_sub_guide_parents || [];
  const tours = preview.referencing_tours || [];
  const curriculums = preview.curriculum_refs || [];
  const quizzes = preview.quiz_refs || [];
  const quizQuestions = quizzes.reduce((sum, q) => sum + q.question_count, 0);
  const quizCount = preview.quiz_item_count || 0;
  const practiceCount = preview.practice_record_count || 0;
  const noteCount = preview.note_count || 0;

  const hasAny =
    prereqs.length > 0 ||
    parents.length > 0 ||
    tours.length > 0 ||
    curriculums.length > 0 ||
    quizzes.length > 0 ||
    quizCount > 0 ||
    practiceCount > 0 ||
    noteCount > 0;

  if (!hasAny) {
    return (
      <div className="text-xs text-dim bg-primary/50 border border-border rounded-[5px] px-3 py-2">
        No other guides, tours, questions, quizzes, or curriculums reference this guide.
      </div>
    );
  }

  return (
    <div className="bg-primary/50 border border-border rounded-[5px] p-3 flex flex-col gap-2 text-xs">
      <div className="text-[10.5px] font-semibold uppercase tracking-[0.4px] text-dim">
        {mode === 'rename'
          ? 'References that will be updated automatically'
          : 'Workspace references affected'}
      </div>

      {prereqs.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] text-muted font-medium">
            Prerequisite in {prereqs.length} guide{prereqs.length === 1 ? '' : 's'}:
          </span>
          <div className="flex flex-wrap gap-1">
            {prereqs.map((id) => (
              <span
                key={id}
                className="font-mono text-[11px] bg-card border border-border rounded px-1.5 py-0.5 text-main"
              >
                {id}
              </span>
            ))}
          </div>
        </div>
      )}

      {parents.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] text-muted font-medium">
            Sub-guide of {parents.length} parent{parents.length === 1 ? '' : 's'}:
          </span>
          <div className="flex flex-wrap gap-1">
            {parents.map((p, idx) => (
              <span
                key={`${p.parent_guide_id}-${idx}`}
                className={`font-mono text-[11px] rounded px-1.5 py-0.5 border ${
                  mode === 'delete' && p.would_violate_require_subguides
                    ? 'bg-status-error/10 border-status-error/40 text-status-error font-semibold'
                    : 'bg-card border-border text-main'
                }`}
                title={
                  mode === 'delete' && p.would_violate_require_subguides
                    ? 'Removing this sub-guide would leave parent with 0 sub-guides'
                    : `Segment ${segmentLabel(p.segment, 'L')}`
                }
              >
                {p.parent_guide_id}
                {mode === 'delete' && p.would_violate_require_subguides ? ' (last sub-guide)' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {tours.length > 0 && (
        <div className="text-[11.5px] text-body">
          <span className="text-muted font-medium">Tours:</span> {tours.join(', ')}
        </div>
      )}

      {quizCount > 0 && (
        <div className="text-[11.5px] text-body">
          <span className="text-muted font-medium">Question bank:</span> {quizCount} question
          {quizCount === 1 ? '' : 's'} in <code className="font-mono text-[11px]">items.yaml</code>
        </div>
      )}

      {quizzes.length > 0 && (
        <div className="text-[11.5px] text-body">
          <span className="text-muted font-medium">Quizzes:</span>{' '}
          {quizzes.map((q) => q.quiz_title).join(', ')}
          {mode === 'delete' && quizQuestions > 0 && (
            <span className="text-dim">
              {' '}
              — {quizQuestions} question{quizQuestions === 1 ? '' : 's'} inside will stay and still
              name this guide
            </span>
          )}
        </div>
      )}

      {curriculums.length > 0 && (
        <div className="text-[11.5px] text-body">
          <span className="text-muted font-medium">Curriculums:</span>{' '}
          {curriculums.map((c) => `${c.curriculum_title} (${c.unit_title})`).join(', ')}
          {mode === 'delete' && !unlink && (
            <span className="text-dim"> — will display as planned</span>
          )}
        </div>
      )}

      {practiceCount > 0 && (
        <div className="text-[11.5px] text-body">
          <span className="text-muted font-medium">Practice history:</span> {practiceCount} record
          {practiceCount === 1 ? '' : 's'}
        </div>
      )}

      {noteCount > 0 && (
        <div className="text-[11.5px] text-body">
          <span className="text-muted font-medium">Your notes:</span> {noteCount} note
          {noteCount === 1 ? '' : 's'}
          {mode === 'delete' && (
            <span className="text-dim">
              {' '}
              — will stay under “Guides no longer here” in the Notes tab
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function RenameGuideModal({ guideId }: { guideId: string }) {
  const studio = useStudio();
  const [newId, setNewId] = useState(guideId);
  const [submitting, setSubmitting] = useState(false);
  const [blockingIssues, setBlockingIssues] = useState<graph.ValidationIssueDTO[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNewId(guideId);
    setBlockingIssues([]);
    setErrorMessage('');
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => clearTimeout(t);
  }, [guideId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newId.trim();
    if (!trimmed || trimmed === guideId) return;

    setSubmitting(true);
    setBlockingIssues([]);
    setErrorMessage('');
    try {
      const res = await studio.renameGuide(guideId, trimmed);
      if (!res.saved) {
        const errs = (res.validation?.issues || []).filter((i) => i.severity === 'error');
        setBlockingIssues(errs);
        if (errs.length === 0) setErrorMessage('Rename was blocked by validation.');
      }
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to rename guide'));
    } finally {
      setSubmitting(false);
    }
  }

  const canConfirm =
    Boolean(newId.trim()) && newId.trim() !== guideId && !submitting;

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="w-[420px] max-w-full max-h-[86vh] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Rename Guide</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover"
          onClick={() => studio.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="rename-guide-input" className="field-label">
            New Guide Name (ID)
          </label>
          <input
            id="rename-guide-input"
            ref={inputRef}
            type="text"
            value={newId}
            onChange={(e) => {
              setNewId(e.target.value);
              if (blockingIssues.length > 0) setBlockingIssues([]);
              if (errorMessage) setErrorMessage('');
            }}
            className="input-field font-mono text-xs"
          />
        </div>
      </div>

      {(blockingIssues.length > 0 || errorMessage) && (
        <div className="px-4 py-2.5 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error max-h-28 overflow-y-auto">
          {errorMessage && <div>{errorMessage}</div>}
          {blockingIssues.length > 0 && (
            <ul className="m-0 pl-4 flex flex-col gap-0.5">
              {blockingIssues.map((iss, idx) => (
                <li key={`${iss.code}-${idx}`}>{iss.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!canConfirm}>
          {submitting ? 'Renaming…' : 'Rename Guide'}
        </button>
      </div>
    </form>
  );
}

const MoveGuideModal = observer(function MoveGuideModal({ guideId }: { guideId: string }) {
  const studio = useStudio();
  const currentSummary = studio.graph?.guides.find((g) => g.id === guideId);
  const currentFolder = currentSummary?.folder_path || '';

  const [folderMode, setFolderMode] = useState(currentFolder);
  const [customFolder, setCustomFolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setFolderMode(currentFolder);
    setCustomFolder('');
    setErrorMessage('');
  }, [guideId, currentFolder]);

  const targetFolder = folderMode === NEW_FOLDER_SENTINEL ? customFolder.trim() : folderMode;
  const unchanged = targetFolder === currentFolder;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMessage('');
    try {
      const res = await studio.moveGuide(guideId, targetFolder);
      if (!res.saved) {
        const msg = res.validation?.issues?.find((i) => i.severity === 'error')?.message;
        setErrorMessage(msg || 'Could not move guide.');
      }
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to move guide'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="w-[420px] max-w-full bg-surface border border-border rounded-[6px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Move "{guideId}"</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover"
          onClick={() => studio.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        <div className="text-xs text-dim">
          Current location:{' '}
          <code className="font-mono text-main">
            {currentFolder ? `${currentFolder}/${guideId}.md` : `${guideId}.md`}
          </code>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="move-guide-folder" className="field-label">
            Destination Folder
          </label>
          <select
            id="move-guide-folder"
            value={folderMode}
            onChange={(e) => {
              setFolderMode(e.target.value);
              setErrorMessage('');
            }}
            className="input-field text-xs"
          >
            <option value="">(Workspace Root)</option>
            {studio.guideFolders.map((f) => (
              <option key={f} value={f}>
                {f}/
              </option>
            ))}
            <option value={NEW_FOLDER_SENTINEL}>+ New folder…</option>
          </select>
        </div>

        {folderMode === NEW_FOLDER_SENTINEL && (
          <div className="flex flex-col gap-1">
            <label htmlFor="move-guide-custom" className="field-label">
              New Folder Path
            </label>
            <input
              id="move-guide-custom"
              type="text"
              autoFocus
              value={customFolder}
              onChange={(e) => {
                setCustomFolder(e.target.value);
                setErrorMessage('');
              }}
              placeholder="e.g., 02_Data_Structures"
              className="input-field font-mono text-xs"
            />
          </div>
        )}

        <p className="m-0 text-[11px] text-dim">
          Moving a guide keeps its ID and all graph links intact.
        </p>
      </div>

      {errorMessage && (
        <div className="px-4 py-2 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error">
          {errorMessage}
        </div>
      )}

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={
            submitting ||
            unchanged ||
            (folderMode === NEW_FOLDER_SENTINEL && !customFolder.trim())
          }
        >
          {submitting ? 'Moving…' : 'Move Guide'}
        </button>
      </div>
    </form>
  );
});

function DeleteGuideModal({ guideId }: { guideId: string }) {
  const studio = useStudio();
  const [unlinkReferences, setUnlinkReferences] = useState(true);
  const [itemAction, setItemAction] = useState<'delete' | 'orphan'>('delete');
  const [preview, setPreview] = useState<workspace.ImpactPreviewDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [blockingIssues, setBlockingIssues] = useState<graph.ValidationIssueDTO[]>([]);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMessage('');
    void studio
      .previewDeleteGuide(guideId, unlinkReferences)
      .then((res) => {
        if (cancelled) return;
        setPreview(res);
        setBlockingIssues(res.blocking_errors || []);
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMessage(String(err?.message || err || 'Failed to inspect delete impact'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [guideId, unlinkReferences]);

  async function handleConfirmDelete() {
    setSubmitting(true);
    setErrorMessage('');
    try {
      const res = await studio.deleteGuide(guideId, {
        unlink_references: unlinkReferences,
        item_action: itemAction
      });
      if (!res.saved) {
        const errs = (res.validation?.issues || []).filter((i) => i.severity === 'error');
        setBlockingIssues(errs);
        if (errs.length === 0) setErrorMessage('Delete was blocked by validation.');
      }
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to delete guide'));
    } finally {
      setSubmitting(false);
    }
  }

  const hasRefs =
    (preview?.referencing_prereq_guides?.length || 0) > 0 ||
    (preview?.referencing_sub_guide_parents?.length || 0) > 0 ||
    (preview?.referencing_tours?.length || 0) > 0 ||
    (preview?.curriculum_refs?.length || 0) > 0 ||
    (preview?.quiz_refs || []).some((q) => q.related);

  return (
    <div className="w-[470px] max-w-full max-h-[86vh] bg-surface border border-border rounded-[6px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Delete "{guideId}"?</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover"
          onClick={() => studio.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        <p className="m-0 text-xs text-body leading-[1.5]">
          This permanently removes <code className="font-mono text-main">{guideId}.md</code> from
          disk.
        </p>

        {loading ? (
          <div className="text-xs text-dim">Inspecting workspace references…</div>
        ) : (
          preview && (
            <>
              <ImpactPreviewList preview={preview} mode="delete" unlink={unlinkReferences} />

              {hasRefs && (
                <label className="flex items-center gap-2 text-xs text-body cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unlinkReferences}
                    onChange={(e) => setUnlinkReferences(e.target.checked)}
                  />
                  <span>Remove references from other guides, tours, quizzes and curriculums</span>
                </label>
              )}

              {preview.quiz_item_count > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
                  <span className="field-label">
                    Linked Questions ({preview.quiz_item_count})
                  </span>
                  <label className="flex items-center gap-2 text-xs text-body cursor-pointer">
                    <input
                      type="radio"
                      name="delete-item-action"
                      checked={itemAction === 'delete'}
                      onChange={() => setItemAction('delete')}
                    />
                    <span>
                      Delete {preview.quiz_item_count} linked question
                      {preview.quiz_item_count === 1 ? '' : 's'} &amp; practice records
                    </span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-body cursor-pointer">
                    <input
                      type="radio"
                      name="delete-item-action"
                      checked={itemAction === 'orphan'}
                      onChange={() => setItemAction('orphan')}
                    />
                    <span>Keep questions in items.yaml as orphaned</span>
                  </label>
                </div>
              )}
            </>
          )
        )}
      </div>

      {(blockingIssues.length > 0 || errorMessage) && (
        <div className="px-4 py-2.5 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error max-h-32 overflow-y-auto">
          <div className="font-semibold mb-1">Delete blocked by graph validation</div>
          {errorMessage && <div>{errorMessage}</div>}
          {blockingIssues.length > 0 && (
            <ul className="m-0 pl-4 flex flex-col gap-0.5">
              {blockingIssues.map((iss, idx) => (
                <li key={`${iss.code}-${idx}`}>{iss.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger"
          disabled={loading || submitting || !preview?.can_proceed}
          onClick={() => void handleConfirmDelete()}
        >
          {submitting ? 'Deleting…' : 'Delete Guide'}
        </button>
      </div>
    </div>
  );
}

const GuideLifecycleModals = observer(function GuideLifecycleModals() {
  const studio = useStudio();
  const modal = studio.lifecycleModal;

  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        studio.closeLifecycleModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal]);

  if (!modal) return null;

  return (
    <div
      className="fixed inset-0 bg-scrim-strong backdrop-blur-[2px] z-[9990] flex justify-center items-center p-4"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          studio.closeLifecycleModal();
        }
      }}
    >
      {modal.type === 'rename' && <RenameGuideModal guideId={modal.guideId} />}
      {modal.type === 'move' && <MoveGuideModal guideId={modal.guideId} />}
      {modal.type === 'delete' && <DeleteGuideModal guideId={modal.guideId} />}
    </div>
  );
});

export default GuideLifecycleModals;
