import type { ReactNode } from 'react';

/** A link to a help or license page, or to a graph's source. It sends no referrer, because a published graph's address is secret. */
export default function HelpAnchor({
  href,
  className,
  onClick,
  children
}: {
  href: string;
  className: string;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={onClick}
    >
      <span>{children}</span>
      <span aria-hidden="true">↗</span>
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
