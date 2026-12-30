import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import PracticeRunner from '../practice/PracticeRunner';

export interface NodeInspectorExtraTab {
  id: string;
  label: ReactNode;
  content: ReactNode;
}

export interface NodeInspectorProps {
  extraTabs?: NodeInspectorExtraTab[];
  detailsOverride?: ReactNode;
  quickActionsExtra?: ReactNode;
}

const NodeInspector = observer(function NodeInspector({
  extraTabs = [],
  detailsOverride,
  quickActionsExtra
}: NodeInspectorProps) {
  const studio = useQstStore();
  const guide = studio.selectedGuide;
  const activeTab = studio.layout.activeRightTab;
  const activeExtraTab = extraTabs.find((t) => t.id === activeTab);

  return (
    <section className="bg-surface border-l border-border flex flex-col overflow-hidden h-full">
      <div className="h-10 px-2.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="editorial-tab-group border-b-0 h-full items-end">
          <button
            type="button"
            className={`editorial-tab h-full ${
              activeTab === 'inspector' ? 'is-active' : ''
            }`}
            onClick={() => {
              studio.layout.activeRightTab = 'inspector';
            }}
          >
            Details
          </button>
          {extraTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`editorial-tab h-full ${
                activeTab === tab.id ? 'is-active' : ''
              }`}
              onClick={() => {
                studio.layout.setActiveRightTab(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            className={`editorial-tab h-full ${
              activeTab === 'practice' ? 'is-active' : ''
            }`}
            onClick={() => void studio.practice.openPracticeTab()}
          >
            Practice
            {studio.practice.practiceStage === 'running' &&
              activeTab !== 'practice' && (
                <span
                  className="inline-block w-[6px] h-[6px] rounded-full bg-status-success ml-[2px] align-middle"
                  title="Active practice session in progress"
                />
              )}
          </button>
        </div>

        <button
          type="button"
          className="bg-transparent border-0 border-b border-transparent text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-none hover:text-main hover:border-b-border-focus"
          onClick={() => {
            studio.layout.setRightPaneOpen(false);
          }}
          title="Close Right Panel"
        >
          Hide
        </button>
      </div>

      {activeTab === 'inspector' ? (
        detailsOverride !== undefined ? (
          detailsOverride
        ) : guide ? (
          <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-3">
            {/* Summary Card */}
            <div className="bg-card border border-border rounded-[2px] px-3 py-2.5 flex flex-col gap-1 min-w-0">
              <div className="flex justify-between items-center gap-2 min-w-0">
                <h3
                  className="m-0 font-serif text-[15px] font-semibold text-main min-w-0 overflow-hidden text-ellipsis whitespace-nowrap select-text"
                  title={guide.id}
                >
                  {guide.id}
                </h3>
                <span className="scope-pill active-scope-pill" title={guide.scope}>
                  {guide.scope}
                </span>
              </div>
              <div className="text-xs text-dim flex items-center gap-1.5 flex-wrap">
                <span>{guide.line_count} lines</span>
                <span>•</span>
                <span>
                  {studio.quizItems.length} question{studio.quizItems.length === 1 ? '' : 's'}
                </span>
                {guide.folder_path && (
                  <>
                    <span>•</span>
                    <span className="font-mono text-[10.5px] truncate" title={guide.folder_path}>
                      {guide.folder_path}/
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Quick Switch to Practice */}
            <div className="flex flex-col gap-1.5">
              {studio.quizItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary w-full mt-0"
                  onClick={() =>
                    void studio.practice.openPracticeTab('guide', guide.id, { forceOverview: true })
                  }
                >
                  Practice Questions ({studio.quizItems.length}) →
                </button>
              )}
              {guide.sub_guides && guide.sub_guides.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary w-full mt-0"
                  onClick={() =>
                    void studio.practice.openPracticeTab('subtree', guide.id, {
                      forceOverview: true
                    })
                  }
                >
                  Practice Subtree →
                </button>
              )}
              {guide.prerequisites && guide.prerequisites.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary w-full mt-0"
                  onClick={() =>
                    void studio.practice.openPracticeTab('learning_path', guide.id, {
                      forceOverview: true
                    })
                  }
                >
                  Practice Learning Path →
                </button>
              )}
              {quickActionsExtra}
            </div>

            {/* Tags */}
            {guide.tags && guide.tags.length > 0 && (
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Tags ({guide.tags.length})</span>
                <div className="flex flex-wrap gap-1 items-center">
                  {guide.tags.map((tag) => (
                    <span
                      key={tag}
                      className="bg-card border border-border rounded-[4px] px-2 py-0.5 text-[11px] text-muted inline-flex items-center gap-1"
                    >
                      <span>{tag}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Prerequisites */}
            <div className="flex flex-col gap-[5px]">
              <span className="field-label">
                Prerequisites ({guide.prerequisites?.length || 0})
              </span>
              {guide.prerequisites && guide.prerequisites.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {guide.prerequisites.map((prereq) => (
                    <button
                      key={prereq}
                      type="button"
                      className="bg-card border border-border rounded-[4px] px-2 py-1 text-xs text-main cursor-pointer transition-all duration-100 inline-flex items-center gap-1 hover:border-border-focus hover:bg-card-hover"
                      onClick={() => void studio.selectGuide(prereq)}
                    >
                      {prereq}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-dim italic">
                  Foundational leaf (no prerequisites)
                </div>
              )}
            </div>

            {/* Linked Sub-guides */}
            {guide.sub_guides && guide.sub_guides.length > 0 && (
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Sub-Guides ({guide.sub_guides.length})</span>
                <div className="flex flex-wrap gap-1">
                  {guide.sub_guides.map((sg) => (
                    <button
                      key={`${sg.guide}-${sg.segment}`}
                      type="button"
                      className="bg-card border border-border rounded-[4px] px-2 py-1 text-xs text-main cursor-pointer transition-all duration-100 inline-flex items-center gap-1 hover:border-border-focus hover:bg-card-hover"
                      onClick={() => void studio.selectGuide(sg.guide)}
                    >
                      <span>{sg.guide}</span>
                      <span className="text-[10px] text-dim">{sg.segment}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Learning Path Sequence */}
            {studio.learningPath && studio.learningPath.length > 0 && (
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Prerequisite Dependency Order</span>
                <div className="flex flex-col gap-1 bg-card border border-border rounded px-2.5 py-2">
                  {studio.learningPath.map((step, idx) => (
                    <div
                      key={step}
                      className={`flex items-center gap-1.5 text-xs ${
                        step === guide.id ? 'font-semibold text-main' : 'text-body'
                      }`}
                    >
                      <span className="text-dim text-[11px] w-4">{idx + 1}.</span>
                      <button
                        type="button"
                        className="bg-transparent border-none text-inherit cursor-pointer text-xs p-0 text-left hover:underline"
                        onClick={() => void studio.selectGuide(step)}
                      >
                        {step}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-dim text-xs p-4 text-center">
            Select a guide from the sidebar to inspect details.
          </div>
        )
      ) : activeExtraTab ? (
        activeExtraTab.content
      ) : (
        <PracticeRunner />
      )}
    </section>
  );
});

export default NodeInspector;
