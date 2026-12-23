import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';

const UnsavedChangesModal = observer(function UnsavedChangesModal() {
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
            Unsaved changes in {guideId}
          </h2>
        </div>

        <div className="p-4 text-xs text-body leading-[1.55]">
          You have unsaved edits in <span className="font-mono text-main">{guideId}</span>. Save
          or discard them before you {pending.actionLabel}?
        </div>

        <div className="px-4 py-2.5 border-t border-border bg-card flex justify-between items-center gap-2">
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => void studio.editor.resolveUnsavedGuard('discard')}
          >
            Discard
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
              {pending.confirmLabel || 'Save & Continue'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default UnsavedChangesModal;
