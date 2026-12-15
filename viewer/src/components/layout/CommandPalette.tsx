import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';

interface PaletteItem {
  id: string;
  label: string;
  category: 'guide' | 'quiz' | 'action';
  detail?: string;
  action: () => void;
}

const TAG_STYLES: Record<PaletteItem['category'], string> = {
  guide: 'bg-status-info/15 text-status-info',
  quiz: 'bg-status-success/15 text-status-success',
  action: 'bg-status-action/15 text-status-action'
};

const CommandPalette = observer(function CommandPalette() {
  const [commandQuery, setCommandQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = studio.showCommandPalette;

  useEffect(() => {
    if (isOpen) {
      setCommandQuery('');
      setSelectedIndex(0);
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  function close() {
    studio.showCommandPalette = false;
  }

  function getPaletteItems(): PaletteItem[] {
    const items: PaletteItem[] = [
      {
        id: 'act-toggle-theme',
        label:
          studio.theme === 'dark'
            ? 'Theme: Switch to Light Mode'
            : 'Theme: Switch to Dark Mode',
        category: 'action',
        action: () => studio.toggleTheme()
      },
      {
        id: 'act-graph-view',
        label:
          studio.graphCenterView === 'map'
            ? 'Graph View: Switch to Reader'
            : 'Graph View: Switch to Metro Map',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.setGraphCenterView(studio.graphCenterView === 'map' ? 'reader' : 'map');
        }
      },
      {
        id: 'act-copy-link',
        label: 'Copy Shareable Link to Current View',
        category: 'action',
        action: () => {
          void studio.copyCurrentLink();
        }
      },
      {
        id: 'act-export-progress',
        label: 'Export Study Progress (JSON)',
        category: 'action',
        action: () => studio.exportProgressFile()
      },
      {
        id: 'act-sidebar',
        label:
          studio.workspaceMode === 'quizzes'
            ? studio.quizSidebarOpen
              ? 'Hide Quiz List Sidebar'
              : 'Show Quiz List Sidebar'
            : studio.leftPaneOpen
              ? 'Hide Guide Navigator'
              : 'Show Guide Navigator',
        category: 'action',
        detail: 'Ctrl+B',
        action: () => {
          if (studio.workspaceMode === 'quizzes') {
            studio.toggleQuizSidebar();
          } else {
            studio.toggleLeftPane();
          }
        }
      },
      {
        id: 'act-inspector',
        label: studio.rightPaneOpen
          ? 'Hide Practice & Details Panel'
          : 'Show Practice & Details Panel',
        category: 'action',
        action: () => studio.toggleRightPane()
      },
      {
        id: 'act-tab-inspector',
        label: 'Right Panel: Show Guide Details',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.activeRightTab = 'inspector';
          studio.rightPaneOpen = true;
          if (studio.isCompactViewport) studio.leftPaneOpen = false;
        }
      },
      {
        id: 'act-tab-practice',
        label: 'Right Panel: Show Practice',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          void studio.openPracticeTab();
        }
      },
      {
        id: 'act-zoom-in',
        label: 'Zoom In',
        category: 'action',
        detail: 'Ctrl++',
        action: () => studio.zoomIn()
      },
      {
        id: 'act-zoom-out',
        label: 'Zoom Out',
        category: 'action',
        detail: 'Ctrl+-',
        action: () => studio.zoomOut()
      },
      {
        id: 'act-zoom-reset',
        label: 'Reset Zoom to 100%',
        category: 'action',
        detail: 'Ctrl+0',
        action: () => studio.resetZoom()
      }
    ];

    if (studio.standaloneQuizzes.length > 0) {
      items.unshift({
        id: 'act-mode-toggle',
        label:
          studio.workspaceMode === 'quizzes'
            ? 'Mode: Switch to Graph Workspace'
            : 'Mode: Switch to Standalone Quizzes',
        category: 'action',
        action: () =>
          studio.setWorkspaceMode(studio.workspaceMode === 'quizzes' ? 'graph' : 'quizzes')
      });
    }

    if (studio.startLine !== null) {
      items.push({
        id: 'act-clear-anchor',
        label: `Clear Line Highlight (Lines ${studio.getActiveSegment()})`,
        category: 'action',
        action: () => studio.clearLineAnchor()
      });
    }

    if (studio.graph) {
      studio.graph.guides.forEach((g) => {
        items.push({
          id: `guide-${g.id}`,
          label: g.id,
          category: 'guide',
          detail: `${g.scope} • ${g.line_count} lines`,
          action: () => {
            studio.setWorkspaceMode('graph');
            void studio.selectGuide(g.id);
          }
        });
      });

      studio.standaloneQuizzes.forEach((q) => {
        const detailParts = [
          q.folder_path || '',
          `${q.item_count} questions`,
          q.tags?.length ? q.tags.join(', ') : ''
        ].filter(Boolean);
        items.push({
          id: `quiz-${q.id}`,
          label: q.title,
          category: 'quiz',
          detail: detailParts.join(' • '),
          action: () => {
            studio.setWorkspaceMode('quizzes');
            void studio.selectStandaloneQuiz(q.id);
          }
        });
      });
    }

    if (!commandQuery.trim()) return items;

    const q = commandQuery.toLowerCase();
    return items.filter(
      (it) =>
        it.label.toLowerCase().includes(q) || (it.detail && it.detail.toLowerCase().includes(q))
    );
  }

  const items = getPaletteItems();
  const safeSelectedIndex = items.length > 0 ? Math.min(selectedIndex, items.length - 1) : 0;

  function handleKeydown(e: ReactKeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, items.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + Math.max(1, items.length)) % Math.max(1, items.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (items[safeSelectedIndex]) {
        items[safeSelectedIndex].action();
        close();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  }

  return (
    <div
      className="fixed inset-0 bg-[var(--scrim-strong-bg)] backdrop-blur-[2px] z-[9999] flex justify-center items-start pt-[100px]"
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={handleKeydown}
    >
      <div className="w-[540px] max-w-[90vw] bg-surface border border-border rounded-[6px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col">
        <div className="flex items-center px-3.5 py-2.5 gap-2.5 border-b border-border bg-card">
          <span className="text-[10px] font-bold uppercase text-dim tracking-[0.5px]">Find</span>
          <input
            ref={inputRef}
            type="text"
            value={commandQuery}
            onChange={(e) => {
              setCommandQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a guide name, quiz, or command..."
            className="flex-1 bg-transparent border-none text-[13px] text-main outline-none"
            onKeyDown={handleKeydown}
          />
          <kbd className="bg-surface border border-border rounded-[3px] px-1.5 py-0.5 text-[10px] text-dim">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1 flex flex-col gap-px">
          {items.length === 0 ? (
            <div className="p-5 text-center text-dim text-xs">
              No matching guides, quizzes, or commands
            </div>
          ) : (
            items.map((it, idx) => (
              <button
                key={it.id}
                type="button"
                className={`w-full flex justify-between items-center px-2.5 py-2 rounded-[4px] border-none text-xs cursor-pointer text-left transition-colors duration-75 ${
                  idx === safeSelectedIndex
                    ? 'bg-card-hover text-main'
                    : 'bg-transparent text-muted hover:bg-card-hover hover:text-main'
                }`}
                onClick={() => {
                  it.action();
                  close();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-[10px] font-bold uppercase px-1.5 py-px rounded-[3px] tracking-[0.4px] shrink-0 ${TAG_STYLES[it.category]}`}
                  >
                    {it.category}
                  </span>
                  <span className="whitespace-nowrap overflow-hidden text-ellipsis">{it.label}</span>
                </div>
                {it.detail && (
                  <span className="text-[11px] text-dim shrink-0 ml-2">{it.detail}</span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
});

export default CommandPalette;
