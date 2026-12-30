import { useEffect, useRef, useState, type ReactNode } from 'react';
import { GraphApi, type Share } from './api';
import { studioPath } from './routes';
import { formatSize, saveFile } from './share';

const LINK = 'text-main underline underline-offset-[3px]';

function Problems({ title, messages }: { title: string; messages: string[] }) {
  return (
    <section>
      <h3 className="m-0 mb-1 text-[13px] font-semibold text-main">{title}</h3>
      <ul className="m-0 pl-4 max-h-[160px] overflow-y-auto list-disc text-[12px] wrap-anywhere">
        {messages.map((message, i) => (
          <li key={i}>{message}</li>
        ))}
      </ul>
    </section>
  );
}

function Choice({
  checked,
  onChange,
  children
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex items-start gap-2 py-1 cursor-pointer">
      <input
        type="checkbox"
        className="mt-[3px] shrink-0 accent-main cursor-pointer"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}

function NextSteps({ fileName }: { fileName: string }) {
  return (
    <>
      <p className="m-0">
        <strong className="text-main wrap-anywhere">{fileName}</strong> is in your downloads. To put
        it online for free with Netlify:
      </p>
      <ol className="m-0 pl-5 list-decimal flex flex-col gap-1">
        <li>
          Sign in to{' '}
          <a href="https://app.netlify.com" target="_blank" rel="noreferrer" className={LINK}>
            Netlify
          </a>
          , or create a free account.
        </li>
        <li>Add a project, and drop in the ZIP file.</li>
        <li>When Netlify asks, publish it publicly.</li>
        <li>If you want a different name in the link, change it now.</li>
        <li>Copy the site’s link and send it to anyone.</li>
      </ol>
      <p className="m-0">
        Any other host for static websites works too, but some need you to unzip the file first. The
        site needs a host, so opening its index.html on your computer shows nothing.
      </p>
      <p className="m-0">
        To update the site, share the graph again and drop the new file on the project’s Deploys page
        in Netlify. Keep the same name, because a new one breaks the old link and your readers lose
        their progress.
      </p>
    </>
  );
}

export interface ShareDialogProps {
  library: string;
  name: string;
  onShowErrors?: () => void;
  onClose: () => void;
}

/** Asks what to include in a graph's website, downloads it, then says how to put it online. */
export default function ShareDialog({ library, name, onShowErrors, onClose }: ShareDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [api] = useState(() => new GraphApi(library, name));
  const [share, setShare] = useState<Share | null>(null);
  const [included, setIncluded] = useState<ReadonlySet<string>>(new Set());
  const [allowSearch, setAllowSearch] = useState(false);
  const [status, setStatus] = useState<'choosing' | 'making' | 'done'>('choosing');
  const [failure, setFailure] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
    api.share().then(setShare, (err: Error) => setFailure(err.message));
  }, [api]);

  const include = (path: string, on: boolean) => {
    const next = new Set(included);
    if (on) next.add(path);
    else next.delete(path);
    setIncluded(next);
  };

  const download = async (fileName: string) => {
    setStatus('making');
    setFailure('');
    try {
      const site = await api.downloadSite({
        materials: [...included],
        allow_search: allowSearch
      });
      // Closing the dialog cancels the download.
      if (!dialog.current?.open) return;
      saveFile(site, fileName);
      setStatus('done');
    } catch (err) {
      setFailure((err as Error).message);
      setStatus('choosing');
    }
  };

  const close = () => dialog.current?.close();
  const hasErrors = share !== null && share.errors.length > 0;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="share-title"
      className="m-auto p-0 w-[480px] max-w-[calc(100vw-32px)] max-h-[calc(100dvh-32px)] bg-surface text-body border border-border rounded-[2px] shadow-[var(--shadow-popover)] backdrop:bg-scrim-strong"
      onClose={onClose}
    >
      <div className="px-4 py-3 border-b border-border bg-card">
        <h2 id="share-title" className="m-0 font-serif text-[15px] font-semibold text-main">
          {status === 'done' ? 'Put your website online' : 'Share as a website'}
        </h2>
      </div>

      <div className="px-4 py-3 flex flex-col gap-3 text-[13px] leading-[1.6]" aria-live="polite">
        {status === 'done' && share ? (
          <NextSteps fileName={share.file_name} />
        ) : hasErrors ? (
          <>
            <p className="m-0">Fix these errors in Edit before you share the graph.</p>
            <Problems title="Errors" messages={share.errors} />
          </>
        ) : share ? (
          <>
            <p className="m-0">
              Download this graph as a website that anyone can read and practice with. Quest doesn’t
              upload anything, and your own notes and progress are left out.
            </p>
            {share.warnings.length > 0 && (
              <Problems title="Warnings" messages={share.warnings} />
            )}
            {share.materials.length > 0 && (
              <fieldset className="m-0 p-0 border-0 min-w-0">
                <legend className="p-0 text-[13px] font-semibold text-main">
                  Include course files
                </legend>
                <p className="m-0 text-[12px] text-muted">
                  Only tick files you’re allowed to share. The others will show as unavailable.
                </p>
                <div className="mt-1 max-h-[200px] overflow-y-auto">
                  {share.materials.map(({ path, title, size }) => (
                    <Choice
                      key={path}
                      checked={included.has(path)}
                      onChange={(on) => include(path, on)}
                    >
                      <span className="flex-1 min-w-0 wrap-anywhere" title={path}>
                        {title || path}
                      </span>
                      <span className="shrink-0 pr-1 text-[12px] text-muted">
                        {formatSize(size)}
                      </span>
                    </Choice>
                  ))}
                </div>
              </fieldset>
            )}
            <Choice checked={allowSearch} onChange={setAllowSearch}>
              <span>Let search engines list the website</span>
            </Choice>
          </>
        ) : (
          !failure && <p className="m-0">Checking the graph…</p>
        )}
        {failure && (
          <p role="alert" className="m-0 text-status-error wrap-anywhere">
            {failure}
          </p>
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end gap-2">
        {status === 'done' ? (
          <button type="button" autoFocus className="btn btn-secondary" onClick={close}>
            Done
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={close}>
              Cancel
            </button>
            {hasErrors &&
              (onShowErrors ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    close();
                    onShowErrors();
                  }}
                >
                  Show errors
                </button>
              ) : (
                <a href={studioPath(name)} className="btn btn-primary no-underline">
                  Open in Edit
                </a>
              ))}
            {share && !hasErrors && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={status === 'making'}
                onClick={() => void download(share.file_name)}
              >
                {status === 'making' ? 'Making the website…' : 'Download website'}
              </button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
