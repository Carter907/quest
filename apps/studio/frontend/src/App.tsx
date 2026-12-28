import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import type { PaletteItem } from '@qst/ui/components/layout/CommandPalette';
import NewGraphModal from '@qst/editor/components/graph/NewGraphModal';
import Studio from '@qst/editor/components/Studio';
import { getDirectoryName, getParentDirectory } from '@qst/editor/stores/types';
import EssayDictation from '@qst/ui/components/practice/EssayDictation';
import { studio } from './state';
import TopBar from './components/layout/TopBar';

const EVERYTHING = { graph: true, items: true, quizzes: true, curriculums: true };

const PALETTE_ACTIONS: PaletteItem[] = [
  {
    id: 'act-open-dir',
    label: 'Workspace: Open Knowledge Graph Directory...',
    category: 'action',
    detail: 'Ctrl+O',
    action: () => void studio.handleNativeFolderPick()
  },
  {
    id: 'act-new-graph',
    label: 'Workspace: New Knowledge Graph...',
    category: 'action',
    action: () => studio.openNewGraphModal()
  },
  {
    id: 'act-reload-ws',
    label: 'Workspace: Reload from Disk',
    category: 'action',
    detail: 'Ctrl+R',
    action: () => void studio.refreshWorkspace(EVERYTHING, false)
  }
];

/** Opens a graph from a folder. */
const Start = observer(function Start() {
  return (
    <div className="flex-1 flex justify-center items-center bg-primary p-5">
      <div className="w-[480px] max-w-full bg-surface border border-border rounded-[2px] p-8 flex flex-col gap-6 shadow-[var(--shadow-popover)]">
        <div className="text-center border-b border-border pb-5">
          <span className="inline-block font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-accent border-b border-accent/60 pb-1">
            Quest Studio
          </span>
          <h2 className="mt-3 mb-1.5 font-serif text-[22px] font-semibold tracking-[-0.015em] text-main">
            Knowledge Graph Editing &amp; Review
          </h2>
          <p className="m-0 font-serif italic text-[13px] text-muted leading-[1.55]">
            Explore Quest knowledge graphs, read line-anchored guides, and author active-recall questions.
          </p>
        </div>

        <div className="flex items-center justify-center gap-4">
          <button
            type="button"
            className="btn btn-primary h-9 px-4 text-xs"
            onClick={() => void studio.handleNativeFolderPick()}
          >
            Open Directory…
          </button>
          <button
            type="button"
            className="btn btn-secondary h-9 px-4 text-xs"
            onClick={() => studio.openNewGraphModal()}
          >
            Create New Graph…
          </button>
        </div>

        {studio.recentGraphs.length > 0 && (
          <div>
            <h3 className="font-mono text-[10px] font-semibold uppercase text-dim tracking-[0.08em] mt-0 mb-2">
              Recent Workspaces
            </h3>
            <div className="flex flex-col max-h-[170px] overflow-y-auto border-t border-border">
              {studio.recentGraphs.map((rPath) => (
                <button
                  key={rPath}
                  type="button"
                  className="w-full flex flex-col items-start gap-0.5 bg-transparent border-0 border-b border-border px-2.5 py-2 rounded-none text-main cursor-pointer text-[11.5px] text-left transition-colors duration-130 hover:bg-tint hover:border-b-accent"
                  onClick={() => void studio.handleLoadGraph(rPath)}
                  title={rPath}
                >
                  <span className="font-medium text-main whitespace-nowrap overflow-hidden text-ellipsis w-full">
                    {getDirectoryName(rPath)}
                  </span>
                  <span className="font-mono text-[9.5px] text-dim whitespace-nowrap overflow-hidden text-ellipsis w-full">
                    {rPath}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-between flex-wrap gap-2 border-t border-border pt-3.5 font-mono">
          <div className="text-[10px] text-dim flex items-center gap-1.5">
            <kbd className="border-b border-border-focus px-0.5 text-muted">
              Ctrl+P
            </kbd>{' '}
            Search
          </div>
          <div className="text-[10px] text-dim flex items-center gap-1.5">
            <kbd className="border-b border-border-focus px-0.5 text-muted">
              Ctrl+O
            </kbd>{' '}
            Open
          </div>
          <div className="text-[10px] text-dim flex items-center gap-1.5">
            <kbd className="border-b border-border-focus px-0.5 text-muted">
              Ctrl+B
            </kbd>{' '}
            Sidebar
          </div>
          <div className="text-[10px] text-dim flex items-center gap-1.5">
            <kbd className="border-b border-border-focus px-0.5 text-muted">
              Ctrl+±
            </kbd>{' '}
            Zoom
          </div>
        </div>
      </div>
    </div>
  );
});

const NewGraph = observer(function NewGraph() {
  if (!studio.showNewGraphModal) return null;
  return (
    <NewGraphModal
      parentDir={getParentDirectory(studio.graphDir)}
      onBrowse={() => studio.selectParentDirectory()}
      onCreate={(parentDir, folderName, input) =>
        studio.createGraphWorkspace(parentDir, folderName, input)
      }
      onClose={() => studio.closeNewGraphModal()}
    />
  );
});

/** Studio's window. The shortcuts here would get in the way of a browser's own. */
export default function App() {
  useEffect(() => {
    void studio.init();

    const handleWheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest('.qst-metro-map')) {
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (e.deltaY < 0) {
          studio.layout.zoomIn();
        } else if (e.deltaY > 0) {
          studio.layout.zoomOut();
        }
      }
    };

    const handleKeydown = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return;
      if (e.key === 'o' || e.key === 'O') {
        e.preventDefault();
        void studio.handleNativeFolderPick();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void studio.refreshWorkspace(EVERYTHING, false);
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('keydown', handleKeydown);
    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('keydown', handleKeydown);
    };
  }, []);

  return (
    <Studio
      store={studio}
      topBar={<TopBar />}
      start={<Start />}
      dialogs={<NewGraph />}
      paletteActions={PALETTE_ACTIONS}
      renderEssayDictationSlot={(props) =>
        studio.client.dictation && <EssayDictation client={studio.client.dictation} {...props} />
      }
    />
  );
}
