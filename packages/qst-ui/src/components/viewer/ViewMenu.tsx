import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useViewer } from './useViewer';
import { useMenu } from './useMenu';

function Choice({
  active,
  onClick,
  children
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`editorial-toggle flex-1 ${active ? 'is-active' : ''}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 px-2.5 py-1" role="group" aria-label={label}>
      <span className="w-12 shrink-0 text-[11px] text-dim">{label}</span>
      <div className="flex-1 flex items-center">{children}</div>
    </div>
  );
}

const ViewMenu = observer(function ViewMenu() {
  const studio = useViewer();
  const { open, setOpen, wrapRef, buttonRef } = useMenu();
  const { layout, welcomeOpen } = studio;

  return (
    <div className="relative" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`editorial-toggle w-8 ${open ? 'is-active' : ''}`}
        aria-expanded={open}
        aria-label="View options"
        title="View options"
        onClick={() => setOpen(!open)}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="8" r="1.4" />
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="13" cy="8" r="1.4" />
        </svg>
      </button>

      {open && (
        <div className="absolute top-8 right-0 w-60 bg-surface border border-border rounded-[2px] py-1 shadow-[var(--shadow-popover)]">
          {studio.workspaceMode === 'graph' && studio.graph && (
            <Row label="View">
              <Choice
                active={!welcomeOpen && layout.graphCenterView === 'reader'}
                onClick={() => studio.openGraphView('reader')}
              >
                Reader
              </Choice>
              <Choice
                active={!welcomeOpen && layout.graphCenterView === 'map'}
                onClick={() => studio.openGraphView('map')}
              >
                Map
              </Choice>
            </Row>
          )}
          <Row label="Theme">
            <Choice active={layout.theme === 'light'} onClick={() => layout.setTheme('light')}>
              Light
            </Choice>
            <Choice active={layout.theme === 'dark'} onClick={() => layout.setTheme('dark')}>
              Dark
            </Choice>
          </Row>
          <Row label="Zoom">
            <button
              type="button"
              className="editorial-toggle flex-1 disabled:opacity-25 disabled:cursor-not-allowed"
              disabled={layout.zoomLevel <= 70}
              onClick={() => layout.zoomOut()}
              title="Zoom out (Ctrl+-)"
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              className="editorial-toggle flex-1 font-mono"
              onClick={() => layout.resetZoom()}
              title="Reset zoom to 100% (Ctrl+0)"
            >
              {layout.zoomLevel}%
            </button>
            <button
              type="button"
              className="editorial-toggle flex-1 disabled:opacity-25 disabled:cursor-not-allowed"
              disabled={layout.zoomLevel >= 200}
              onClick={() => layout.zoomIn()}
              title="Zoom in (Ctrl++)"
              aria-label="Zoom in"
            >
              +
            </button>
          </Row>
          <div className="h-px bg-border my-1" />
          <button
            type="button"
            className="w-full bg-transparent border-none text-main text-[11px] font-medium px-2.5 py-[7px] cursor-pointer text-left hover:bg-card-hover"
            onClick={() => {
              void studio.copyCurrentLink();
              setOpen(false);
            }}
          >
            Copy link
          </button>
        </div>
      )}
    </div>
  );
});

export default ViewMenu;
