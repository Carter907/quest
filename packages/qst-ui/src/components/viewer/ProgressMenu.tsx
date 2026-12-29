import { useRef, useState, type ChangeEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { useViewer } from './useViewer';
import { useMenu } from './useMenu';

const ProgressMenu = observer(function ProgressMenu() {
  const studio = useViewer();
  const { open, setOpen, wrapRef, buttonRef } = useMenu();
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  function toggleProgressMenu() {
    setOpen(!open);
    setConfirmReset(false);
  }

  function handleExport() {
    void studio.exportProgressFile();
    setOpen(false);
  }

  function triggerImport() {
    fileInputRef.current?.click();
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const text = await file.text();
    await studio.importProgressText(text);
    setOpen(false);
  }

  function handleResetClick() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    studio.resetAllProgress();
    setConfirmReset(false);
    setOpen(false);
  }

  return (
    <div className="relative min-w-0" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className="max-w-full inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-0 border-b border-transparent rounded-none text-main text-xs cursor-pointer transition-colors duration-130 hover:bg-tint hover:border-border-focus"
        onClick={toggleProgressMenu}
        aria-expanded={open}
        title="Graph Info & Study Progress Backup"
      >
        <svg
          className="text-muted shrink-0"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M2 2.5A1.5 1.5 0 013.5 1h9A1.5 1.5 0 0114 2.5v11a.5.5 0 01-.77.42L8 10.6l-5.23 3.32A.5.5 0 012 13.5v-11z" />
        </svg>
        <span className="font-semibold max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis">
          {studio.graph ? studio.graph.title : 'Quest'}
        </span>
        <span className="text-dim text-[9px]">▾</span>
      </button>

      {open && (
        <div className="absolute top-8 left-0 w-60 bg-surface border border-border rounded-[2px] p-1 shadow-[var(--shadow-popover)]">
          {studio.availableModes.length > 1 && (
            <div className="@min-[640px]:hidden" role="group" aria-label="Workspace mode">
              {studio.availableModes.map(({ mode, label, count }) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={!studio.welcomeOpen && studio.workspaceMode === mode}
                  className={`w-full flex items-center justify-between bg-transparent border-none text-[12px] px-2.5 py-[9px] cursor-pointer text-left hover:bg-card-hover ${
                    !studio.welcomeOpen && studio.workspaceMode === mode
                      ? 'text-accent font-semibold'
                      : 'text-main'
                  }`}
                  onClick={() => {
                    studio.setWorkspaceMode(mode);
                    setOpen(false);
                  }}
                >
                  <span>{label}</span>
                  {count !== undefined && (
                    <span className="text-[10px] text-dim font-mono">{count}</span>
                  )}
                </button>
              ))}
              <div className="h-px bg-border my-1" />
            </div>
          )}
          {studio.options.libraryUrl && (
            <>
              <a
                href={studio.options.libraryUrl}
                className="block text-main text-[11px] font-medium px-2.5 py-[7px] no-underline hover:bg-card-hover"
              >
                All graphs
              </a>
              <div className="h-px bg-border my-1" />
            </>
          )}
          {studio.graph && !studio.welcomeOpen && (
            <>
              <button
                type="button"
                className="w-full bg-transparent border-none text-main text-[11px] font-medium px-2.5 py-[7px] cursor-pointer text-left hover:bg-card-hover"
                onClick={() => {
                  studio.showWelcome();
                  setOpen(false);
                }}
              >
                About this graph
              </button>
              <div className="h-px bg-border my-1" />
            </>
          )}
          <div className="text-[9px] font-mono font-semibold uppercase tracking-[0.08em] text-dim px-2.5 pt-1 pb-0.5">
            Local Study Progress
          </div>
          <button
            type="button"
            className="w-full flex items-center justify-between bg-transparent border-none text-main text-[11px] font-medium px-2.5 py-[7px] rounded-none cursor-pointer text-left hover:bg-card-hover"
            onClick={handleExport}
          >
            <span>Export Progress JSON...</span>
          </button>
          {!studio.options.progressOutsideBrowser && (
            <>
              <button
                type="button"
                className="w-full flex items-center justify-between bg-transparent border-none text-main text-[11px] font-medium px-2.5 py-[7px] rounded-none cursor-pointer text-left hover:bg-card-hover"
                onClick={triggerImport}
              >
                <span>Import Progress JSON...</span>
              </button>
              <div className="h-px bg-border my-1" />
              <button
                type="button"
                className="w-full flex items-center justify-between bg-transparent border-none text-status-error text-[11px] font-medium px-2.5 py-[7px] rounded-none cursor-pointer text-left hover:bg-card-hover"
                onClick={handleResetClick}
              >
                <span>
                  {!confirmReset
                    ? 'Reset Local Progress'
                    : studio.notes?.count
                      ? 'Click again to reset. Notes are kept.'
                      : 'Click again to confirm reset'}
                </span>
              </button>
            </>
          )}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleFileSelected}
      />
    </div>
  );
});

export default ProgressMenu;
