import Icon from './Icon';
import Link from './Link';
import { QUEST, RELEASES, SITE } from './links';
import { useTheme } from './theme';

/** The landing page's header, with links that fit the hub. */
export default function Header() {
  const [light, toggleTheme] = useTheme();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-primary/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        <a href={SITE} className="flex items-center gap-2.5 text-main">
          <img src="/quest-mark.svg" alt="" width="22" height="22" className="shrink-0" />
          <span className="font-editorial text-base font-bold tracking-tight">Quest</span>
        </a>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          <a href="/" aria-current="page" className="btn btn-ghost text-main">
            <Icon name="layers" />
            All Graphs
          </a>
          <a href={`${SITE}catalog`} className="btn btn-ghost">
            <Icon name="library" />
            Catalog
          </a>
          <a href={`${SITE}#quickstart`} className="btn btn-ghost">
            <Icon name="terminal" />
            Get Started
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Light theme"
            aria-pressed={light}
            title="Switch theme"
            onClick={toggleTheme}
            className="btn btn-ghost btn-icon"
          >
            <Icon name={light ? 'moon' : 'sun'} />
          </button>
          <Link href={QUEST} className="btn btn-secondary max-sm:hidden">
            <Icon name="github" />
            GitHub
          </Link>
          <Link href={RELEASES} className="btn btn-primary">
            <Icon name="download" />
            Download Quest
          </Link>
        </div>
      </div>
    </header>
  );
}
