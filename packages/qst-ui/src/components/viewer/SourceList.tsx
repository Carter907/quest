import type { BundleGraphDTO } from '../../models';
import HelpAnchor from './HelpAnchor';

/** The works a graph is based on, if its author named any. */
export default function SourceList({ sources }: { sources: BundleGraphDTO['sources'] }) {
  if (sources.length === 0) return null;
  return (
    <section className="mt-12">
      <h2 className="m-0 px-2 pb-2 border-b border-border text-[13px] font-semibold text-main">
        Based on
      </h2>
      <ul className="mt-3 mb-0 p-0 list-none flex flex-col gap-3">
        {sources.map((source, index) => (
          <li key={index} className="px-2 text-xs leading-[1.6] text-muted wrap-anywhere">
            <div className="text-[13.5px] leading-[1.4] text-body">
              {source.url ? (
                <HelpAnchor
                  href={source.url}
                  className="inline-flex gap-1 underline decoration-border underline-offset-[3px] hover:text-main hover:decoration-border-focus"
                >
                  {source.title}
                </HelpAnchor>
              ) : (
                source.title
              )}
            </div>
            {source.by && <div>{source.by}</div>}
            {source.note && <div>{source.note}</div>}
          </li>
        ))}
      </ul>
    </section>
  );
}
