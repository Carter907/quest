import { observer } from 'mobx-react-lite';
import { BRIEF_NOTICE_MS } from '../../stores/viewer/noticeStore';
import { useViewer } from './useViewer';

const Notices = observer(function Notices() {
  const studio = useViewer();
  return (
    <div
      className="fixed bottom-4 inset-x-4 z-[180] flex flex-col items-center gap-2 pointer-events-none"
      role="region"
      aria-label="Notifications"
      aria-live="polite"
    >
      {studio.notices.notices.map((notice) => (
        <div
          key={notice.id}
          className={`pointer-events-auto max-w-[460px] bg-surface border border-border border-l-2 rounded-[2px] shadow-[var(--shadow-popover)] px-3 py-2 flex items-start gap-2.5 ${
            notice.tone === 'error' ? 'border-l-status-error' : 'border-l-accent'
          } ${notice.sticky ? '' : 'brief-notice'}`}
          style={notice.sticky ? undefined : { animationDuration: `${BRIEF_NOTICE_MS}ms` }}
        >
          <span className="min-w-0 text-xs text-main break-words select-text">{notice.text}</span>
          {notice.sticky && (
            <button
              type="button"
              className="bg-transparent border-none text-dim hover:text-main hover:bg-tint px-1 py-0.5 -mr-1 rounded-[2px] text-[11px] leading-none cursor-pointer shrink-0"
              onClick={() => studio.notices.dismiss(notice.id)}
              aria-label="Dismiss notification"
              title="Dismiss"
            >
              ✕
            </button>
          )}
        </div>
      ))}
    </div>
  );
});

export default Notices;
