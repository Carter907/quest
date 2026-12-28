import { observer } from 'mobx-react-lite';
import type { ToastItem } from '../../stores/layoutStore';
import { useStudio } from '../useStudio';

const TONE_BORDER: Record<ToastItem['tone'], string> = {
  info: 'border-l-accent',
  success: 'border-l-status-success',
  warning: 'border-l-status-warn',
  error: 'border-l-status-error'
};

const ToastViewport = observer(function ToastViewport() {
  const studio = useStudio();
  if (studio.layout.toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-9 right-4 z-[180] flex flex-col gap-2 max-w-[380px] pointer-events-none"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {studio.layout.toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`pointer-events-auto bg-surface border border-border border-l-2 ${TONE_BORDER[toast.tone]} rounded-[2px] shadow-[var(--shadow-popover)] px-3 py-2 flex items-start gap-2.5`}
        >
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <div className="text-xs font-medium text-main break-words">
              {toast.message}
            </div>
            {toast.detail && (
              <div className="text-[11px] text-muted break-words">
                {toast.detail}
              </div>
            )}
          </div>
          <button
            type="button"
            className="bg-transparent border-none text-dim hover:text-main hover:bg-tint px-1 py-0.5 -mr-1 -mt-0.5 rounded-[2px] text-[11px] leading-none cursor-pointer shrink-0"
            onClick={() => studio.layout.dismissToast(toast.id)}
            aria-label="Dismiss notification"
            title="Dismiss"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
});

export default ToastViewport;
