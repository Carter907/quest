import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';

interface PaletteItem {
  id: string;
  label: string;
  category: 'guide' | 'quiz' | 'curriculum' | 'action';
  detail?: string;
  action: () => void;
}

const TAG_STYLES: Record<PaletteItem['category'], string> = {
  guide: 'bg-status-info/15 text-status-info',
  quiz: 'bg-status-success/15 text-status-success',
  curriculum: 'bg-status-warn/15 text-status-warn',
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
        id: 'act-open',
        label: 'Open Directory...',
        category: 'action',
        detail: 'Ctrl+O',
        action: () => {
          void studio.handleNativeFolderPick();
        }
      },
      {
        id: 'act-new-graph',
        label: 'Create New Knowledge Graph...',
        category: 'action',
        action: () => {
          studio.openNewGraphModal();
        }
      },
      {
        id: 'act-reload-workspace',
        label: 'Reload Workspace from Disk',
        category: 'action',
        detail: 'Ctrl+R',
        action: () => {
          void studio.refreshWorkspace(
            { graph: true, items: true, quizzes: true, curriculums: true },
            false
          );
        }
      },
      {
        id: 'act-mode-toggle',
        label:
          studio.workspaceMode === 'quizzes'
            ? 'Mode: Switch to Graph Workspace'
            : 'Mode: Switch to Standalone Quizzes',
        category: 'action',
        action: () =>
          studio.setWorkspaceMode(studio.workspaceMode === 'quizzes' ? 'graph' : 'quizzes')
      },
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
        id: 'act-sidebar',
        label:
          studio.workspaceMode === 'curriculums'
            ? studio.layout.curriculumSidebarOpen
              ? 'Hide Curriculum Tracks Sidebar'
              : 'Show Curriculum Tracks Sidebar'
            : studio.workspaceMode === 'quizzes'
              ? studio.layout.quizSidebarOpen
                ? 'Hide Quiz List Sidebar'
                : 'Show Quiz List Sidebar'
              : studio.layout.leftPaneOpen
                ? 'Hide Left Guide Navigator'
                : 'Show Left Guide Navigator',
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
        label:
          studio.workspaceMode === 'curriculums'
            ? studio.layout.curriculumInspectorOpen
              ? 'Hide Curriculum Inspector'
              : 'Show Curriculum Inspector'
            : studio.layout.rightPaneOpen
              ? 'Hide Right Panel'
              : 'Show Right Panel',
        category: 'action',
        action: () => {
          if (studio.workspaceMode === 'curriculums') {
            studio.layout.toggleCurriculumInspector();
          } else {
            studio.layout.toggleRightPane();
          }
        }
      },
      {
        id: 'act-tab-inspector',
        label: 'Right Panel: Show Guide Details',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.layout.activeRightTab = 'inspector';
          studio.layout.rightPaneOpen = true;
          if (studio.layout.isCompactViewport) studio.layout.leftPaneOpen = false;
        }
      },
      {
        id: 'act-tab-questions',
        label: 'Right Panel: Show Questions',
        category: 'action',
        action: () => {
          studio.setWorkspaceMode('graph');
          studio.layout.activeRightTab = 'questions';
          studio.layout.rightPaneOpen = true;
          if (studio.layout.isCompactViewport) studio.layout.leftPaneOpen = false;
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

    if (studio.startLine !== null) {
      items.push({
        id: 'act-clear-anchor',
        label: `Reset Segment Anchor (Lines ${studio.getActiveSegment()})`,
        category: 'action',
        action: () => {
          studio.startLine = null;
          studio.endLine = null;
        }
      });
    }

    if (studio.graph) {
      items.push({
        id: 'act-new-guide',
        label: 'Guide: Create New Guide...',
        category: 'action',
        action: () => {
          studio.openNewGuideModal();
        }
      });

      items.push({
        id: 'act-new-curriculum',
        label: 'Curriculum: Create New Curriculum...',
        category: 'action',
        action: () => {
          studio.curriculum.openNewCurriculumModal();
        }
      });

      if (studio.curriculum.selectedCurriculum) {
        const currId = studio.curriculum.selectedCurriculum.id;
        items.push(
          {
            id: 'act-toggle-curriculum-edit',
            label: studio.curriculum.isEditing
              ? `Curriculum: Exit Edit Mode (${currId})`
              : `Curriculum: Edit "${studio.curriculum.selectedCurriculum.title}"`,
            category: 'action',
            detail: 'Ctrl+E',
            action: () => {
              studio.setWorkspaceMode('curriculums');
              if (studio.curriculum.isEditing) {
                studio.curriculum.exitEditMode(false);
              } else {
                studio.curriculum.startEditing();
              }
            }
          },
          {
            id: 'act-rename-curriculum',
            label: `Curriculum: Rename "${currId}"...`,
            category: 'action',
            action: () => studio.curriculum.openLifecycleModal('rename', currId)
          },
          {
            id: 'act-move-curriculum',
            label: `Curriculum: Move "${currId}" to Folder...`,
            category: 'action',
            action: () => studio.curriculum.openLifecycleModal('move', currId)
          },
          {
            id: 'act-duplicate-curriculum',
            label: `Curriculum: Duplicate "${currId}"...`,
            category: 'action',
            action: () => studio.curriculum.openLifecycleModal('duplicate', currId)
          },
          {
            id: 'act-reset-curriculum',
            label: `Curriculum: Reset Progress for "${currId}"...`,
            category: 'action',
            action: () => studio.curriculum.openLifecycleModal('reset', currId)
          },
          {
            id: 'act-delete-curriculum',
            label: `Curriculum: Delete "${currId}"...`,
            category: 'action',
            action: () => studio.curriculum.openLifecycleModal('delete', currId)
          }
        );
      }

      if (studio.selectedGuide) {
        const currentId = studio.selectedGuide.id;
        items.push(
          {
            id: 'act-toggle-guide-edit',
            label: studio.editor.isGuideEditing
              ? `Guide: Exit Edit Mode (${currentId})`
              : `Guide: Edit "${currentId}"`,
            category: 'action',
            detail: 'Ctrl+E',
            action: () => {
              if (studio.editor.isGuideEditing) {
                studio.editor.exitGuideEditMode(false);
              } else {
                studio.editor.startEditingGuide();
              }
            }
          },
          {
            id: 'act-rename-guide',
            label: `Guide: Rename "${currentId}"...`,
            category: 'action',
            action: () => {
              studio.openRenameGuideModal(currentId);
            }
          },
          {
            id: 'act-move-guide',
            label: `Guide: Move "${currentId}" to Folder...`,
            category: 'action',
            action: () => {
              studio.openMoveGuideModal(currentId);
            }
          },
          {
            id: 'act-delete-guide',
            label: `Guide: Delete "${currentId}"...`,
            category: 'action',
            action: () => {
              studio.openDeleteGuideModal(currentId);
            }
          }
        );
      }

      items.push(
        {
          id: 'act-graph-settings',
          label: 'Workspace: Graph Settings & Manifest',
          category: 'action',
          detail: studio.graph.manifest_file || 'manifest.yaml',
          action: () => {
            studio.openSettingsModal('manifest');
          }
        },
        {
          id: 'act-graph-tours',
          label: 'Workspace: Manage Tours',
          category: 'action',
          detail: `${studio.graph.tours?.length || 0} tours`,
          action: () => {
            studio.openSettingsModal('tours');
          }
        },
        {
          id: 'act-graph-health',
          label: 'Workspace: Graph Validation & Issues',
          category: 'action',
          detail: studio.validationResult
            ? `${studio.validationResult.error_count} errors • ${studio.validationResult.warning_count} warnings`
            : undefined,
          action: () => {
            studio.openHealthDrawer('issues');
          }
        },
        {
          id: 'act-graph-stats',
          label: 'Workspace: Graph Statistics',
          category: 'action',
          detail: `${studio.graph.guides.length} guides`,
          action: () => {
            studio.openHealthDrawer('stats');
          }
        }
      );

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
          `${c.progress?.percent || 0}%`,
          `${c.unit_count} units`,
          c.timeline || ''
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
      setSelectedIndex(
        (prev) => (prev - 1 + Math.max(1, items.length)) % Math.max(1, items.length)
      );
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
                className={`w-full flex justify-between items-center px-2.5 py-2 rounded-none border-0 border-l-2 text-xs cursor-pointer text-left transition-colors duration-75 ${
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
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono text-[9.5px] font-semibold uppercase px-1.5 py-px rounded-[2px] tracking-[0.06em] shrink-0 ${TAG_STYLES[it.category]}`}
                  >
                    {it.category}
                  </span>
                  <span className="whitespace-nowrap overflow-hidden text-ellipsis">{it.label}</span>
                </div>
                {it.detail && (
                  <span className="font-mono text-[10.5px] text-dim shrink-0 ml-2">{it.detail}</span>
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
