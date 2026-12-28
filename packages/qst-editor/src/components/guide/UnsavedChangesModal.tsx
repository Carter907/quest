import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';

const UnsavedChangesModal = observer(function UnsavedChangesModal() {
  const studio = useStudio();
  const pending = studio.editor.pendingUnsavedGuard;
  const guideId = studio.editor.guideDraft?.guideId || studio.selectedGuideId;

  useEffect(() => {
    if (!pending) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        void studio.editor.resolveUnsavedGuard('cancel');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pending]);

  if (!pending) return null;
  const conflict = pending.reason === 'disk-conflict';

  return (
    <div
      className="fixed inset-0 bg-scrim-strong backdrop-blur-[2px] z-[9995] flex justify-center items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          void studio.editor.resolveUnsavedGuard('cancel');
        }
      }}
    >
      <div className="w-[420px] max-w-full bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-border bg-card">
          <h2 id="unsaved-changes-title" className="m-0 font-serif text-[15px] font-semibold text-main">
            {conflict ? `${guideId} changed on disk` : `Couldn’t save ${guideId}`}
          </h2>
        </div>

        <div className="p-4 text-xs text-body leading-[1.55]">
          {conflict ? (
            <>
              Another program changed <span className="font-mono text-main">{guideId}</span> while
              you had unsaved edits. Which version do you want to keep before you{' '}
              {pending.actionLabel}?
            </>
          ) : (
            <>
              Your latest edits to <span className="font-mono text-main">{guideId}</span> aren’t
              saved. Try again, or discard them before you {pending.actionLabel}?
              {pending.message && (
                <div className="mt-2 text-status-error break-words">{pending.message}</div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border bg-card flex justify-between items-center gap-2">
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => void studio.editor.resolveUnsavedGuard('discard')}
          >
            {conflict ? 'Use Disk Version' : 'Discard'}
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void studio.editor.resolveUnsavedGuard('cancel')}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void studio.editor.resolveUnsavedGuard('save')}
            >
              {conflict ? 'Keep My Edits' : 'Try Again'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default UnsavedChangesModal;
