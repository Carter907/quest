import type { ReactNode } from 'react';

interface LinkProps {
  href: string;
  className?: string;
  children: ReactNode;
}

/** A link to another website, which opens in its own tab. */
export default function Link({ href, className, children }: LinkProps) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}
