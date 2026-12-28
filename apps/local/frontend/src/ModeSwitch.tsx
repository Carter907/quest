import type { MouseEvent } from 'react';

export type Mode = 'read' | 'edit';

const MODES: { mode: Mode; label: string; title: string }[] = [
  { mode: 'read', label: 'Read', title: 'Read and practice this graph' },
  { mode: 'edit', label: 'Edit', title: 'Edit this graph' }
];

export interface ModeSwitchProps {
  mode: Mode;
  /** Address of the same place in the other mode. */
  otherUrl: string;
  onLeave?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

/** Switches a graph between reading and editing. */
export default function ModeSwitch({ mode, otherUrl, onLeave }: ModeSwitchProps) {
  return (
    <nav className="editorial-tab-group border-b-0 shrink-0" aria-label="Read or edit">
      {MODES.map(({ mode: target, label, title }) =>
        target === mode ? (
          <span key={target} className="editorial-tab is-active cursor-default" aria-current="page">
            {label}
          </span>
        ) : (
          <a
            key={target}
            href={otherUrl}
            className="editorial-tab no-underline"
            title={title}
            onClick={onLeave}
          >
            {label}
          </a>
        )
      )}
    </nav>
  );
}
