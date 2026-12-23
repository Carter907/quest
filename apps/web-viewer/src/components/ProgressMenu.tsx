import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../state';

const ProgressMenu = observer(function ProgressMenu() {
  const [showProgressMenu, setShowProgressMenu] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showProgressMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setShowProgressMenu(false);
        setConfirmReset(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [showProgressMenu]);

  function toggleProgressMenu() {
    setShowProgressMenu((prev) => !prev);
    setConfirmReset(false);
  }

  function handleExport() {
    studio.exportProgressFile();
    setShowProgressMenu(false);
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
    studio.importProgressText(text);
    setShowProgressMenu(false);
  }

  function handleResetClick() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    studio.resetAllProgress();
    setConfirmReset(false);
    setShowProgressMenu(false);
  }

  return (
    <div className="relative" ref={menuWrapRef}>
      <button
        type="button"
        className="inline-flex items-center gap-[7px] h-7 px-2 bg-transparent border-0 border-b border-transparent rounded-none text-main text-xs cursor-pointer transition-colors duration-130 hover:bg-tint hover:border-border-focus"
        onClick={toggleProgressMenu}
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
        <span className="font-semibold max-w-[110px] min-[961px]:max-w-[200px] whitespace-nowrap overflow-hidden text-ellipsis">
          {studio.graph ? studio.graph.title : 'Quest'}
        </span>
        <span className="text-dim text-[9px]">▾</span>
      </button>

      {showProgressMenu && (
        <div className="absolute top-8 left-0 w-60 bg-surface border border-border rounded-[2px] p-1 shadow-[var(--shadow-popover)] z-[100]">
          {studio.graph?.description && (
            <>
              <div className="text-[11px] text-muted px-2.5 py-1.5 leading-[1.4]">
                {studio.graph.description}
              </div>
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
          <button
            type="button"
            className="w-full flex items-center justify-between bg-transparent border-none text-main text-[11px] font-medium px-2.5 py-[7px] rounded-none cursor-pointer text-left hover:bg-card-hover"
            onClick={triggerImport}
          >
            <span>Import Progress JSON...</span>
          </button>
          <button
            type="button"
            className="w-full flex items-center justify-between bg-transparent border-none text-main text-[11px] font-medium px-2.5 py-[7px] rounded-none cursor-pointer text-left hover:bg-card-hover"
            onClick={() => {
              void studio.copyCurrentLink();
              setShowProgressMenu(false);
            }}
          >
            <span>Copy Current Link</span>
          </button>
          <div className="h-px bg-border my-1" />
          <button
            type="button"
            className="w-full flex items-center justify-between bg-transparent border-none text-status-error text-[11px] font-medium px-2.5 py-[7px] rounded-none cursor-pointer text-left hover:bg-card-hover"
            onClick={handleResetClick}
          >
            <span>{confirmReset ? 'Click again to confirm reset' : 'Reset Local Progress'}</span>
          </button>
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
