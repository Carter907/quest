import { useEffect, useRef, useState } from 'react';
import Footer from './Footer';
import GraphList, { type ListState } from './GraphList';
import Header from './Header';
import Hero from './Hero';
import { CONTACT, INSTRUCTIONS, ISSUES } from './links';
import { loadGraphs } from './library';
import Link from './Link';

export default function App() {
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadGraphs(controller.signal).then(
      (graphs) => !controller.signal.aborted && setState({ status: 'ready', graphs }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        console.error(error);
        setState({ status: 'failed' });
      }
    );
    return () => controller.abort();
  }, [attempt]);

  // The browser looked for the address's subject before the list was there.
  useEffect(() => {
    if (state.status !== 'ready' || !window.location.hash) return;
    try {
      document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView();
    } catch {
      // The address has a damaged escape, such as %zz.
    }
  }, [state.status]);

  const retry = () => {
    list.current?.focus(); // the button is about to go
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };

  return (
    <div className="flex min-h-screen flex-col text-sm text-body">
      <Header />
      <main className="flex-1">
        <Hero />
        <div ref={list} tabIndex={-1} className="mx-auto max-w-5xl px-4 pt-10 pb-18 outline-none sm:px-6">
          <GraphList state={state} onRetry={retry} />
        </div>
      </main>
      <section aria-label="Contribute" className="border-t border-border bg-surface">
        <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-9 px-4 py-11 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="font-editorial text-xl font-bold tracking-tight text-main">Add a graph</h2>
            <p className="mt-2 mb-3.5 leading-relaxed">
              Write it with Quest, then send it as a pull request on GitHub. Each graph is checked and reviewed before it
              appears here.
            </p>
            <Link href={INSTRUCTIONS} className="btn btn-secondary">
              Read the Instructions
            </Link>
          </div>
          <div>
            <h2 className="font-editorial text-xl font-bold tracking-tight text-main">Report a problem</h2>
            <p className="mt-2 mb-3.5 leading-relaxed">
              For a mistake in a graph, or work shared without permission, open an issue or write to{' '}
              <a href={`mailto:${CONTACT}`} className="text-link wrap-anywhere">
                {CONTACT}
              </a>
              .
            </p>
            <Link href={ISSUES} className="btn btn-secondary">
              Open an Issue
            </Link>
          </div>
        </div>
      </section>
      <Footer />
    </div>
  );
}
