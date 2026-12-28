import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import {
  slugifyCurriculumId,
  validateCurriculumIdInput
} from '../../stores/curriculumEditorHelpers';

const NEW_FOLDER_SENTINEL = '__NEW_FOLDER__';

function RenameCurriculumDialog({ curriculumId }: { curriculumId: string }) {
  const studio = useStudio();
  const track = studio.curriculum.curriculums.find((c) => c.id === curriculumId);
  const existingIds = useMemo(
    () => studio.curriculum.curriculums.filter((c) => c.id !== curriculumId).map((c) => c.id),
    [curriculumId, studio.curriculum.curriculums]
  );

  const [newId, setNewId] = useState(curriculumId);
  const [checkCount, setCheckCount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNewId(curriculumId);
    setErrorMessage('');
    let active = true;
    void studio.curriculum.getCheckCount(curriculumId).then((n) => {
      if (active) setCheckCount(n);
    });
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [curriculumId]);

  const idError =
    newId.trim() && newId.trim() !== curriculumId
      ? validateCurriculumIdInput(newId, existingIds)
      : null;

  const canConfirm =
    Boolean(newId.trim()) && newId.trim() !== curriculumId && !idError && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canConfirm) return;
    setSubmitting(true);
    setErrorMessage('');
    try {
      await studio.curriculum.renameCurriculum(curriculumId, newId.trim());
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to rename curriculum'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="w-[430px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Rename Curriculum</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="rename-curr-input" className="field-label">
            New Curriculum ID (filename)
          </label>
          <input
            id="rename-curr-input"
            ref={inputRef}
            type="text"
            value={newId}
            onChange={(e) => {
              setNewId(e.target.value);
              if (errorMessage) setErrorMessage('');
            }}
            className={`input-field font-mono text-xs ${idError ? 'border-status-error' : ''}`}
            disabled={submitting}
          />
          {idError && <span className="text-[10.5px] text-status-error">{idError}</span>}
        </div>

        <div className="bg-primary/50 border border-border rounded-[4px] px-3 py-2 text-[11.5px] text-muted flex flex-col gap-1">
          <div>
            Updates <code className="font-mono text-main">id</code> and renames file to{' '}
            <code className="font-mono text-main">
              {track?.folder_path ? `${track.folder_path}/` : ''}
              {newId.trim() || curriculumId}.yaml
            </code>
            .
          </div>
          {checkCount !== null && (
            <div className="text-dim">
              {checkCount > 0
                ? `${checkCount} saved progress checkmark${checkCount === 1 ? '' : 's'} in .practice_history.json will be migrated automatically.`
                : 'No saved manual checkmarks to migrate.'}
            </div>
          )}
        </div>

        {errorMessage && (
          <div className="text-xs text-status-error bg-status-error/10 border border-status-error/35 rounded-[4px] px-3 py-2">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!canConfirm}>
          {submitting ? 'Renaming...' : 'Rename'}
        </button>
      </div>
    </form>
  );
}

function MoveCurriculumDialog({ curriculumId }: { curriculumId: string }) {
  const studio = useStudio();
  const track = studio.curriculum.curriculums.find((c) => c.id === curriculumId);
  const currentFolder = track?.folder_path || '';
  const folders = studio.curriculum.curriculumFolders;

  const [folderMode, setFolderMode] = useState(currentFolder);
  const [customFolder, setCustomFolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setFolderMode(currentFolder);
    setCustomFolder('');
    setErrorMessage('');
  }, [curriculumId, currentFolder]);

  const targetFolder =
    folderMode === NEW_FOLDER_SENTINEL ? customFolder.trim() : folderMode.trim();
  const unchanged = targetFolder === currentFolder;
  const canConfirm = !unchanged && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canConfirm) return;
    setSubmitting(true);
    setErrorMessage('');
    try {
      await studio.curriculum.moveCurriculum(curriculumId, targetFolder);
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to move curriculum'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="w-[420px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Move Curriculum</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        <div className="text-xs text-muted">
          Moving <strong className="text-main">{track?.title || curriculumId}</strong> preserves its
          ID and all saved progress.
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="move-curr-folder" className="field-label">
            Destination Folder
          </label>
          <select
            id="move-curr-folder"
            value={folderMode}
            onChange={(e) => setFolderMode(e.target.value)}
            className="input-field text-xs"
            disabled={submitting}
          >
            <option value="">curriculums/ (root)</option>
            {folders.map((f) => (
              <option key={f} value={f}>
                {f}/
              </option>
            ))}
            <option value={NEW_FOLDER_SENTINEL}>+ New folder...</option>
          </select>
          {folderMode === NEW_FOLDER_SENTINEL && (
            <input
              type="text"
              value={customFolder}
              onChange={(e) => setCustomFolder(e.target.value)}
              placeholder="e.g., systems/core"
              className="input-field font-mono text-xs mt-1"
              disabled={submitting}
            />
          )}
        </div>

        {errorMessage && (
          <div className="text-xs text-status-error bg-status-error/10 border border-status-error/35 rounded-[4px] px-3 py-2">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!canConfirm}>
          {submitting ? 'Moving...' : 'Move'}
        </button>
      </div>
    </form>
  );
}

function DuplicateCurriculumDialog({ curriculumId }: { curriculumId: string }) {
  const studio = useStudio();
  const track = studio.curriculum.curriculums.find((c) => c.id === curriculumId);
  const folders = studio.curriculum.curriculumFolders;
  const existingIds = useMemo(
    () => studio.curriculum.curriculums.map((c) => c.id),
    [studio.curriculum.curriculums]
  );

  const [newTitle, setNewTitle] = useState(`${track?.title || curriculumId} (Copy)`);
  const [newId, setNewId] = useState(`${curriculumId}-copy`);
  const [idTouched, setIdTouched] = useState(false);
  const [folderMode, setFolderMode] = useState(track?.folder_path || '');
  const [customFolder, setCustomFolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const baseTitle = `${track?.title || curriculumId} (Copy)`;
    setNewTitle(baseTitle);
    setNewId(`${curriculumId}-copy`);
    setIdTouched(false);
    setFolderMode(track?.folder_path || '');
    setCustomFolder('');
    setErrorMessage('');
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 20);
    return () => clearTimeout(t);
  }, [curriculumId]);

  const idError = newId.trim() ? validateCurriculumIdInput(newId, existingIds) : null;
  const targetFolder =
    folderMode === NEW_FOLDER_SENTINEL ? customFolder.trim() : folderMode.trim();
  const canConfirm = Boolean(newTitle.trim()) && Boolean(newId.trim()) && !idError && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canConfirm) return;
    setSubmitting(true);
    setErrorMessage('');
    try {
      await studio.curriculum.duplicateCurriculum(
        curriculumId,
        newId.trim(),
        newTitle.trim(),
        targetFolder
      );
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to duplicate curriculum'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="w-[440px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Duplicate Curriculum</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="dup-curr-title" className="field-label">
            New Title
          </label>
          <input
            id="dup-curr-title"
            ref={inputRef}
            type="text"
            value={newTitle}
            onChange={(e) => {
              setNewTitle(e.target.value);
              if (!idTouched) setNewId(slugifyCurriculumId(e.target.value));
            }}
            className="input-field text-xs"
            disabled={submitting}
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="dup-curr-id" className="field-label">
            New Curriculum ID
          </label>
          <input
            id="dup-curr-id"
            type="text"
            value={newId}
            onChange={(e) => {
              setNewId(e.target.value);
              setIdTouched(true);
            }}
            className={`input-field font-mono text-xs ${idError ? 'border-status-error' : ''}`}
            disabled={submitting}
          />
          {idError && <span className="text-[10.5px] text-status-error">{idError}</span>}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="dup-curr-folder" className="field-label">
            Folder
          </label>
          <select
            id="dup-curr-folder"
            value={folderMode}
            onChange={(e) => setFolderMode(e.target.value)}
            className="input-field text-xs"
            disabled={submitting}
          >
            <option value="">curriculums/ (root)</option>
            {folders.map((f) => (
              <option key={f} value={f}>
                {f}/
              </option>
            ))}
            <option value={NEW_FOLDER_SENTINEL}>+ New folder...</option>
          </select>
          {folderMode === NEW_FOLDER_SENTINEL && (
            <input
              type="text"
              value={customFolder}
              onChange={(e) => setCustomFolder(e.target.value)}
              placeholder="e.g., archive"
              className="input-field font-mono text-xs mt-1"
              disabled={submitting}
            />
          )}
        </div>

        <div className="text-[11px] text-dim bg-primary/50 border border-border rounded-[4px] px-3 py-2">
          Clones all units, resources, and sign-off items with fresh 0% manual progress.
        </div>

        {errorMessage && (
          <div className="text-xs text-status-error bg-status-error/10 border border-status-error/35 rounded-[4px] px-3 py-2">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={!canConfirm}>
          {submitting ? 'Duplicating...' : 'Duplicate'}
        </button>
      </div>
    </form>
  );
}

function ResetProgressDialog({ curriculumId }: { curriculumId: string }) {
  const studio = useStudio();
  const track = studio.curriculum.curriculums.find((c) => c.id === curriculumId);
  const [checkCount, setCheckCount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    void studio.curriculum.getCheckCount(curriculumId).then((n) => {
      if (active) setCheckCount(n);
    });
    return () => {
      active = false;
    };
  }, [curriculumId]);

  async function handleConfirm() {
    setSubmitting(true);
    setErrorMessage('');
    try {
      await studio.curriculum.resetCurriculumProgress(curriculumId);
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to reset progress'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-[420px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">Reset Curriculum Progress</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3 text-xs text-muted">
        <p className="m-0 leading-relaxed">
          Clear all manual checkmarks for{' '}
          <strong className="text-main">{track?.title || curriculumId}</strong>?
        </p>
        <div className="bg-primary/50 border border-border rounded-[4px] px-3 py-2 flex flex-col gap-1 text-[11.5px]">
          <div>
            Manual checkmarks to clear:{' '}
            <strong className="text-main font-mono">
              {checkCount === null ? '...' : checkCount}
            </strong>
          </div>
          <div className="text-dim">
            Guide practice history and standalone quiz mastery scores are preserved.
          </div>
        </div>
        {errorMessage && (
          <div className="text-xs text-status-error bg-status-error/10 border border-status-error/35 rounded-[4px] px-3 py-2">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => void handleConfirm()}
          disabled={submitting}
        >
          {submitting ? 'Resetting...' : 'Reset Progress'}
        </button>
      </div>
    </div>
  );
}

function DeleteCurriculumDialog({ curriculumId }: { curriculumId: string }) {
  const studio = useStudio();
  const track = studio.curriculum.curriculums.find((c) => c.id === curriculumId);
  const [checkCount, setCheckCount] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    void studio.curriculum.getCheckCount(curriculumId).then((n) => {
      if (active) setCheckCount(n);
    });
    return () => {
      active = false;
    };
  }, [curriculumId]);

  async function handleConfirm() {
    setSubmitting(true);
    setErrorMessage('');
    try {
      await studio.curriculum.deleteCurriculum(curriculumId);
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to delete curriculum'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-[430px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-status-error">Delete Curriculum</h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
          aria-label="Close"
        >
          ✕
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3 text-xs text-muted">
        <p className="m-0 leading-relaxed">
          Permanently delete <strong className="text-main">{track?.title || curriculumId}</strong>?
          Guides, quizzes, and materials referenced by this curriculum will not be deleted.
        </p>

        <div className="bg-primary/50 border border-border rounded-[4px] px-3 py-2 flex flex-col gap-1 text-[11.5px]">
          {track?.file_path && (
            <div className="font-mono text-[10.5px] text-dim truncate" title={track.file_path}>
              {track.file_path}
            </div>
          )}
          <div>
            Units: <strong className="text-main font-mono">{track?.unit_count ?? 0}</strong> ·
            Saved checkmarks to remove:{' '}
            <strong className="text-main font-mono">
              {checkCount === null ? '...' : checkCount}
            </strong>
          </div>
        </div>

        {errorMessage && (
          <div className="text-xs text-status-error bg-status-error/10 border border-status-error/35 rounded-[4px] px-3 py-2">
            {errorMessage}
          </div>
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.curriculum.closeLifecycleModal()}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => void handleConfirm()}
          disabled={submitting}
        >
          {submitting ? 'Deleting...' : 'Delete Curriculum'}
        </button>
      </div>
    </div>
  );
}

function UnsavedCurriculumDialog() {
  const studio = useStudio();
  const guard = studio.curriculum.pendingUnsavedGuard;
  const saving = studio.curriculum.saving;
  if (!guard) return null;
  const conflict = guard.reason === 'disk-conflict';
  const name = studio.curriculum.draft?.title || studio.curriculum.selectedCurriculumId;

  return (
    <div className="w-[420px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
        <h2 className="m-0 text-[13px] font-semibold text-main">
          {conflict ? 'Curriculum Changed on Disk' : 'Couldn’t Save Curriculum'}
        </h2>
        <button
          type="button"
          className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
          onClick={() => studio.curriculum.cancelUnsavedGuard()}
          disabled={saving}
          aria-label="Close"
        >
          ✕
        </button>
      </div>
      <div className="p-4 text-xs text-muted leading-relaxed">
        {conflict ? (
          <>
            Another program changed <strong className="text-main">{name}</strong> while you had
            unsaved edits. Which version do you want to keep before you {guard.label}?
          </>
        ) : (
          <>
            Your latest edits to <strong className="text-main">{name}</strong> aren’t saved. Try
            again, or discard them before you {guard.label}?
            {guard.message && (
              <div className="mt-2 text-status-error break-words">{guard.message}</div>
            )}
          </>
        )}
      </div>
      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => studio.curriculum.cancelUnsavedGuard()}
          disabled={saving}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => studio.curriculum.discardAndProceedUnsavedGuard()}
          disabled={saving}
        >
          {conflict ? 'Use Disk Version' : 'Discard'}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void studio.curriculum.saveAndProceedUnsavedGuard()}
          disabled={saving}
        >
          {saving ? 'Saving...' : conflict ? 'Keep My Edits' : 'Try Again'}
        </button>
      </div>
    </div>
  );
}

const CurriculumLifecycleModals = observer(function CurriculumLifecycleModals() {
  const studio = useStudio();
  const modal = studio.curriculum.lifecycleModal;
  const guard = studio.curriculum.pendingUnsavedGuard;

  useEffect(() => {
    if (!modal && !guard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (guard) studio.curriculum.cancelUnsavedGuard();
        else studio.curriculum.closeLifecycleModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, guard]);

  if (!modal && !guard) return null;

  return (
    <div
      className="fixed inset-0 bg-scrim-strong z-[9990] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          if (guard) studio.curriculum.cancelUnsavedGuard();
          else studio.curriculum.closeLifecycleModal();
        }
      }}
    >
      {guard ? (
        <UnsavedCurriculumDialog />
      ) : modal?.kind === 'rename' ? (
        <RenameCurriculumDialog curriculumId={modal.curriculumId} />
      ) : modal?.kind === 'move' ? (
        <MoveCurriculumDialog curriculumId={modal.curriculumId} />
      ) : modal?.kind === 'duplicate' ? (
        <DuplicateCurriculumDialog curriculumId={modal.curriculumId} />
      ) : modal?.kind === 'reset' ? (
        <ResetProgressDialog curriculumId={modal.curriculumId} />
      ) : modal?.kind === 'delete' ? (
        <DeleteCurriculumDialog curriculumId={modal.curriculumId} />
      ) : null}
    </div>
  );
});

export default CurriculumLifecycleModals;
