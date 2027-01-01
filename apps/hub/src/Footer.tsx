import Link from './Link';
import { QUEST, RELEASES, SITE } from './links';

export default function Footer() {
  const link = 'transition hover:text-main';
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:px-6">
        <p>Quest is free and open source, under the AGPLv3.</p>
        <nav aria-label="Footer" className="flex items-center gap-5">
          <a href={`${SITE}catalog`} className={link}>
            Catalog
          </a>
          <Link href={QUEST} className={link}>
            GitHub
          </Link>
          <Link href={RELEASES} className={link}>
            Releases
          </Link>
        </nav>
      </div>
    </footer>
  );
}
