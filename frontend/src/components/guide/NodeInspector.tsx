import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import QuestionBuilder from '../builder/QuestionBuilder';
import PracticeRunner from '../practice/PracticeRunner';

const NodeInspector = observer(function NodeInspector() {
  const guide = studio.selectedGuide;

  return (
    <section className="bg-surface border-l border-border flex flex-col overflow-hidden h-full">
      <div className="h-[38px] px-2.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="flex gap-[3px]">
          <button
            type="button"
            className={`px-2 py-1 text-[11px] rounded-[3px] cursor-pointer transition-all duration-100 ${
              studio.activeRightTab === 'inspector'
                ? 'text-main bg-surface border border-border font-semibold'
                : 'bg-transparent border border-transparent text-muted font-medium hover:text-main'
            }`}
            onClick={() => {
              studio.activeRightTab = 'inspector';
            }}
          >
            Details
          </button>
          <button
            type="button"
            className={`px-2 py-1 text-[11px] rounded-[3px] cursor-pointer transition-all duration-100 ${
              studio.activeRightTab === 'questions'
                ? 'text-main bg-surface border border-border font-semibold'
                : 'bg-transparent border border-transparent text-muted font-medium hover:text-main'
            }`}
            onClick={() => {
              studio.activeRightTab = 'questions';
            }}
          >
            Author ({studio.quizItems.length})
          </button>
          <button
            type="button"
            className={`px-2 py-1 text-[11px] rounded-[3px] cursor-pointer transition-all duration-100 ${
              studio.activeRightTab === 'practice'
                ? 'text-main bg-surface border border-border font-semibold'
                : 'bg-transparent border border-transparent text-muted font-medium hover:text-main'
            }`}
            onClick={() => void studio.openPracticeTab()}
          >
            Practice
            {studio.practiceStage === 'running' && studio.activeRightTab !== 'practice' && (
              <span
                className="inline-block w-[5px] h-[5px] rounded-full bg-[#3fb950] ml-[5px] align-middle"
                title="Active practice session in progress"
              />
            )}
          </button>
        </div>

        <button
          type="button"
          className="bg-transparent border-none text-dim text-[10px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
          onClick={() => {
            studio.rightPaneOpen = false;
          }}
          title="Close Right Panel"
        >
          Hide
        </button>
      </div>

      {studio.activeRightTab === 'inspector' ? (
        guide ? (
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
            {/* Summary Card */}
            <div className="bg-card border border-border rounded-[5px] px-3 py-2.5 flex flex-col gap-1 min-w-0">
              <div className="flex justify-between items-center gap-2 min-w-0">
                <h3
                  className="m-0 text-sm font-semibold text-main min-w-0 overflow-hidden text-ellipsis whitespace-nowrap"
                  title={guide.id}
                >
                  {guide.id}
                </h3>
                <span className="scope-pill active-scope-pill" title={guide.scope}>
                  {guide.scope}
                </span>
              </div>
              <div className="text-[11px] text-dim flex items-center gap-1.5">
                <span>{guide.line_count} lines</span>
                <span>•</span>
                <span>
                  {studio.quizItems.length} question{studio.quizItems.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            {/* Quick Switch to Practice or Author */}
            <div className="flex flex-col gap-1.5">
              {studio.quizItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary w-full mt-0"
                  onClick={() =>
                    void studio.openPracticeTab('guide', guide.id, { forceOverview: true })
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
                    void studio.openPracticeTab('subtree', guide.id, { forceOverview: true })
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
                    void studio.openPracticeTab('learning_path', guide.id, {
                      forceOverview: true
                    })
                  }
                >
                  Practice Learning Path →
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary w-full mt-0"
                onClick={() => {
                  studio.activeRightTab = 'questions';
                }}
              >
                + Author New Question
              </button>
            </div>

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
                      className="bg-card border border-border rounded-[3px] px-1.5 py-[3px] text-[11px] text-main cursor-pointer transition-all duration-100 inline-flex items-center gap-1 hover:border-border-focus hover:bg-card-hover"
                      onClick={() => void studio.selectGuide(prereq)}
                    >
                      {prereq}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-dim italic">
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
                      className="bg-card border border-border rounded-[3px] px-1.5 py-[3px] text-[11px] text-main cursor-pointer transition-all duration-100 inline-flex items-center gap-1 hover:border-border-focus hover:bg-card-hover"
                      onClick={() => void studio.selectGuide(sg.guide)}
                    >
                      <span>{sg.guide}</span>
                      <span className="text-[9px] text-dim">{sg.segment}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Learning Path Sequence */}
            {studio.learningPath && studio.learningPath.length > 0 && (
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Prerequisite Dependency Order</span>
                <div className="flex flex-col gap-0.5 bg-card border border-border rounded px-2 py-1.5">
                  {studio.learningPath.map((step, idx) => (
                    <div
                      key={step}
                      className={`flex items-center gap-1.5 text-[11px] ${
                        step === guide.id ? 'font-semibold text-accent' : 'text-body'
                      }`}
                    >
                      <span className="text-dim text-[10px] w-3.5">{idx + 1}.</span>
                      <button
                        type="button"
                        className="bg-transparent border-none text-inherit cursor-pointer text-[11px] p-0 text-left hover:underline"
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
      ) : studio.activeRightTab === 'questions' ? (
        <QuestionBuilder />
      ) : (
        <PracticeRunner />
      )}
    </section>
  );
});

export default NodeInspector;
