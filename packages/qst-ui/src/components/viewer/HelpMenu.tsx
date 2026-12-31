import { KNOWLEDGE_GRAPH_HELP, QUEST_SOURCE, VIEWER_HELP } from '../../stores/viewer/helpLinks';
import HelpAnchor from './HelpAnchor';
import { useMenu } from './useMenu';

export default function HelpMenu() {
  const { open, setOpen, wrapRef, buttonRef } = useMenu();

  return (
    <div className="relative shrink-0" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`editorial-toggle w-8 ${open ? 'is-active' : ''}`}
        aria-expanded={open}
        aria-label="Help"
        title="Help"
        onClick={() => setOpen(!open)}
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
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8" />
          <path d="M12 16.5v.01" />
        </svg>
      </button>

      {open && (
        <div className="absolute top-8 right-0 w-56 bg-surface border border-border rounded-[2px] py-1 shadow-[var(--shadow-popover)]">
          {[VIEWER_HELP, KNOWLEDGE_GRAPH_HELP, QUEST_SOURCE].map(({ label, url }) => (
            <HelpAnchor
              key={url}
              href={url}
              className="flex items-center justify-between gap-2 px-2.5 py-[7px] text-[11px] font-medium text-main no-underline hover:bg-card-hover"
              onClick={() => setOpen(false)}
            >
              {label}
            </HelpAnchor>
          ))}
        </div>
      )}
    </div>
  );
}
