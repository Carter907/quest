import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';

export interface PaletteItem {
  id: string;
  label: string;
  category: 'guide' | 'quiz' | 'curriculum' | 'action';
  detail?: string;
  action: () => void;
}

const TAG_STYLES: Record<PaletteItem['category'], string> = {
  guide: 'text-accent',
  quiz: 'text-status-success',
  curriculum: 'text-silver',
  action: 'text-status-action'
};

const CommandPalette = observer(function CommandPalette({
  extraActions = [],
  hiddenActionIds = []
}: {
  extraActions?: PaletteItem[];
  /** Actions that would do nothing in the app's current view. */
  hiddenActionIds?: string[];
}) {
  const studio = useQstStore();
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
    const allActions: PaletteItem[] = [
      {
        id: 'act-toggle-theme',
        label:
          studio.layout.theme === 'dark'
            ? 'Theme: Switch to Light Mode'
            : 'Theme: Switch to Dark Mode',
        category: 'action',
        action: () => studio.layout.toggleTheme()
      },
      {
        id: 'act-graph-view',
        label:
          studio.layout.graphCenterView === 'map'
            ? 'Graph View: Switch to Reader'
            : 'Graph View: Switch to Map',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.layout.setGraphCenterView(
            studio.layout.graphCenterView === 'map' ? 'reader' : 'map'
          );
        }
      },
      ...extraActions,
      {
        id: 'act-sidebar',
        label:
          studio.workspaceMode === 'curriculums'
            ? studio.layout.curriculumSidebarOpen
              ? 'Hide Curriculums Sidebar'
              : 'Show Curriculums Sidebar'
            : studio.workspaceMode === 'quizzes'
              ? studio.layout.quizSidebarOpen
                ? 'Hide Quiz List Sidebar'
                : 'Show Quiz List Sidebar'
              : studio.layout.leftPaneOpen
                ? 'Hide Guide Navigator'
                : 'Show Guide Navigator',
        category: 'action',
        detail: 'Ctrl+B',
        action: () => {
          if (studio.workspaceMode === 'curriculums') {
            studio.layout.toggleCurriculumSidebar();
          } else if (studio.workspaceMode === 'quizzes') {
            studio.layout.toggleQuizSidebar();
          } else {
            studio.layout.toggleLeftPane();
          }
        }
      },
      {
        id: 'act-inspector',
        label: studio.layout.rightPaneOpen
          ? 'Hide Practice & Details Panel'
          : 'Show Practice & Details Panel',
        category: 'action',
        action: () => studio.layout.toggleRightPane()
      },
      {
        id: 'act-tab-inspector',
        label: 'Right Panel: Show Guide Details',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.layout.activeRightTab = 'inspector';
          studio.layout.setRightPaneOpen(true);
        }
      },
      {
        id: 'act-tab-practice',
        label: 'Right Panel: Show Practice',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          void studio.practice.openPracticeTab();
        }
      },
      {
        id: 'act-zoom-in',
        label: 'Zoom In',
        category: 'action',
        detail: 'Ctrl++',
        action: () => studio.layout.zoomIn()
      },
      {
        id: 'act-zoom-out',
        label: 'Zoom Out',
        category: 'action',
        detail: 'Ctrl+-',
        action: () => studio.layout.zoomOut()
      },
      {
        id: 'act-zoom-reset',
        label: 'Reset Zoom to 100%',
        category: 'action',
        detail: 'Ctrl+0',
        action: () => studio.layout.resetZoom()
      }
    ];
    const items = allActions.filter((it) => !hiddenActionIds.includes(it.id));

    if (studio.curriculum.curriculums.length > 0) {
      items.unshift({
        id: 'act-mode-curriculums',
        label:
          studio.workspaceMode === 'curriculums'
            ? 'Mode: Switch to Graph Workspace'
            : 'Mode: Switch to Curriculums',
        category: 'action',
        action: () =>
          studio.setWorkspaceMode(
            studio.workspaceMode === 'curriculums' ? 'graph' : 'curriculums'
          )
      });
    }

    if (studio.quiz.standaloneQuizzes.length > 0) {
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

    if (studio.selectedRanges.length > 0) {
      items.push({
        id: 'act-clear-anchor',
        label: `Clear Line Highlight (Lines ${studio.getActiveSegment()})`,
        category: 'action',
        action: () => studio.clearLineAnchor()
      });
    }

    if (studio.graph) {
      studio.graph.guides.forEach((g) => {
        const detailParts = [
          g.folder_path || '',
          g.scope,
          `${g.line_count} lines`
        ].filter(Boolean);
        items.push({
          id: `guide-${g.id}`,
          label: g.id,
          category: 'guide',
          detail: detailParts.join(' • '),
          action: () => {
            studio.setWorkspaceMode('graph');
            void studio.selectGuide(g.id);
          }
        });
      });

      studio.quiz.standaloneQuizzes.forEach((q) => {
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
            void studio.quiz.selectStandaloneQuiz(q.id);
          }
        });
      });

      studio.curriculum.curriculums.forEach((c) => {
        const detailParts = [
          c.folder_path || '',
          `${c.unit_count} units`,
          c.progress && c.progress.total > 0 ? `${c.progress.percent}%` : ''
        ].filter(Boolean);
        items.push({
          id: `curriculum-${c.id}`,
          label: c.title,
          category: 'curriculum',
          detail: detailParts.join(' • '),
          action: () => {
            studio.setWorkspaceMode('curriculums');
            void studio.curriculum.selectCurriculum(c.id);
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
      className="fixed inset-0 bg-scrim-strong backdrop-blur-[2px] z-[9999] flex justify-center items-start pt-[100px]"
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={handleKeydown}
    >
      <div className="w-[540px] max-w-[90vw] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] overflow-hidden flex flex-col">
        <div className="flex items-center px-3.5 py-2.5 gap-2.5 border-b border-border bg-card">
          <span className="font-mono text-[10px] font-semibold uppercase text-dim tracking-[0.08em]">Find</span>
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
          <kbd className="bg-surface border border-border rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] text-dim">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1 flex flex-col gap-px">
          {items.length === 0 ? (
            <div className="p-5 text-center text-dim text-xs font-serif italic">
              No matching guides, quizzes, or commands
            </div>
          ) : (
            items.map((it, idx) => (
              <button
                key={it.id}
                type="button"
                className={`w-full flex flex-wrap sm:flex-nowrap justify-between items-center gap-y-0.5 px-2.5 py-2 rounded-none border-0 border-l-2 text-xs cursor-pointer text-left transition-colors duration-75 ${
                  idx === safeSelectedIndex
                    ? 'bg-selection border-l-accent text-main'
                    : 'bg-transparent border-l-transparent text-muted hover:bg-card-hover hover:text-main'
                }`}
                onClick={() => {
                  it.action();
                  close();
                }}
                onMouseEnter={() => setSelectedIndex(idx)}
              >
                <div className="flex items-center gap-2 min-w-0 max-w-full">
                  <span
                    className={`font-mono text-[9.5px] font-medium uppercase tracking-[0.07em] w-[72px] shrink-0 ${TAG_STYLES[it.category]}`}
                  >
                    {it.category}
                  </span>
                  <span className="whitespace-nowrap overflow-hidden text-ellipsis">{it.label}</span>
                </div>
                {it.detail && (
                  // Under the name on a small screen, so that it never cuts the name off.
                  <span className="font-mono text-[10.5px] text-dim truncate basis-full pl-20 sm:basis-auto sm:shrink-0 sm:pl-0 sm:ml-2">
                    {it.detail}
                  </span>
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
