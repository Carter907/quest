import { useState } from 'react';
import ShareDialog from './ShareDialog';

export interface ShareButtonProps {
  library: string;
  name: string;
  /** Runs before the dialog opens, which it does by calling `open`. */
  before?: (open: () => void) => void;
  /** Shows the graph's errors on this page. Leave it out to link to the editor. */
  onShowErrors?: () => void;
  className?: string;
  /** When to show the button's label beside its icon. */
  labelClassName?: string;
}

/** Turns a graph into a website that its author can put online. */
export default function ShareButton({
  library,
  name,
  before,
  onShowErrors,
  className = '',
  labelClassName = 'hidden min-[561px]:inline'
}: ShareButtonProps) {
  const [open, setOpen] = useState(false);
  const show = () => setOpen(true);
  return (
    <>
      <button
        type="button"
        className={`editorial-toggle shrink-0 ${className}`}
        aria-label="Share"
        title="Share this graph as a website"
        onClick={() => (before ? before(show) : show())}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7" />
        </svg>
        <span className={labelClassName}>Share</span>
      </button>
      {open && (
        <ShareDialog
          library={library}
          name={name}
          onShowErrors={onShowErrors}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
