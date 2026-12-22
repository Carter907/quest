import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { renderMarkdownWithLatex } from '../../markdown';
import MarkdownView from '../shared/MarkdownView';
import CurriculumInspectorEditor from './CurriculumInspectorEditor';

const TRIAGE_BADGE_STYLES: Record<string, string> = {
  skip: 'bg-tint text-dim border-border',
  skim: 'bg-status-warn/15 text-status-warn border-status-warn/35',
  selective: 'bg-status-info/15 text-status-info border-status-info/35',
  use: 'bg-status-success/15 text-status-success border-status-success/35'
};

const CurriculumInspector = observer(function CurriculumInspector() {
  const detail = studio.curriculum.selectedCurriculum;
  const isEditing = studio.curriculum.isEditing && Boolean(studio.curriculum.draft);

  const hasResources = Boolean(
    isEditing ||
      (detail &&
        ((detail.resources?.primary_spine?.length || 0) > 0 ||
          (detail.resources?.triage?.length || 0) > 0))
  );
  const hasSignoff = Boolean(isEditing || (detail && detail.signoff_checklist.length > 0));
  const totalPlanned =
    (detail?.progress?.planned_guides || 0) + (detail?.progress?.planned_quizzes || 0);
  const signoffComplete = Boolean(
    detail &&
      detail.progress.signoff_total > 0 &&
      detail.progress.signoff_completed === detail.progress.signoff_total
  );
  const trackComplete = Boolean(
    detail && detail.progress.total > 0 && detail.progress.percent === 100
  );

  return (
    <section className="bg-surface border-l border-border flex flex-col overflow-hidden h-full">
      {/* Tabbed Header (mirrors NodeInspector) */}
      <div className="h-10 px-2.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="flex gap-1">
          <button
            type="button"
            className={`px-2.5 py-1 text-xs rounded-[4px] cursor-pointer transition-all duration-100 ${
              studio.layout.activeCurriculumTab === 'overview'
                ? 'text-main bg-surface border border-border font-semibold'
                : 'bg-transparent border border-transparent text-muted font-medium hover:text-main'
            }`}
            onClick={() => {
              studio.layout.activeCurriculumTab = 'overview';
            }}
          >
            Overview
          </button>

          {hasResources && (
            <button
              type="button"
              className={`px-2.5 py-1 text-xs rounded-[4px] cursor-pointer transition-all duration-100 ${
                studio.layout.activeCurriculumTab === 'resources'
                  ? 'text-main bg-surface border border-border font-semibold'
                  : 'bg-transparent border border-transparent text-muted font-medium hover:text-main'
              }`}
              onClick={() => {
                studio.layout.activeCurriculumTab = 'resources';
              }}
            >
              Resources
            </button>
          )}

          {hasSignoff && detail && (
            <button
              type="button"
              className={`px-2.5 py-1 text-xs rounded-[4px] cursor-pointer transition-all duration-100 inline-flex items-center gap-1 ${
                studio.layout.activeCurriculumTab === 'signoff'
                  ? 'text-main bg-surface border border-border font-semibold'
                  : 'bg-transparent border border-transparent text-muted font-medium hover:text-main'
              }`}
              onClick={() => {
                studio.layout.activeCurriculumTab = 'signoff';
              }}
            >
              <span>Sign-Off</span>
              <span
                className={`text-[10px] font-mono ${
                  signoffComplete ? 'text-status-success' : 'text-dim'
                }`}
              >
                {detail.progress.signoff_completed}/{detail.progress.signoff_total}
              </span>
            </button>
          )}
        </div>

        <button
          type="button"
          className="bg-transparent border-none text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-[2px] hover:text-main"
          onClick={() => {
            studio.layout.curriculumInspectorOpen = false;
          }}
          title="Close Inspector Panel"
        >
          Hide
        </button>
      </div>

      {!detail ? (
        <div className="flex-1 flex items-center justify-center text-dim text-xs p-4 text-center">
          Select a curriculum to inspect overview, resources, and sign-off gates.
        </div>
      ) : isEditing ? (
        <CurriculumInspectorEditor />
      ) : studio.layout.activeCurriculumTab === 'overview' ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          {/* Track Summary Card */}
          <div className="bg-card border border-border rounded-[5px] px-3 py-2.5 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <h3 className="m-0 text-[13.5px] font-semibold text-main leading-snug">
                {detail.title}
              </h3>
              {trackComplete && (
                <span className="text-[9.5px] font-mono font-semibold uppercase tracking-[0.4px] px-1.5 py-0.5 rounded-[2px] bg-accent-secondary/15 text-accent-secondary border border-accent-secondary/35 shrink-0">
                  ★ Complete
                </span>
              )}
            </div>
            {detail.subtitle && (
              <div className="text-[11px] text-muted">{detail.subtitle}</div>
            )}
            <div className="text-[10.5px] text-dim flex items-center gap-1.5 flex-wrap">
              <span>{detail.units.length} units</span>
              <span>•</span>
              <span>
                {detail.progress.completed}/{detail.progress.total} required
              </span>
              <span>•</span>
              <span className={trackComplete ? 'text-status-success font-semibold' : 'text-main font-semibold'}>
                {detail.progress.percent}%
              </span>
            </div>
            <div className="mastery-track !h-1.5 mt-1">
              <div
                className="mastery-fill"
                style={{
                  width: `${detail.progress.percent}%`,
                  backgroundColor: trackComplete ? 'var(--color-status-success)' : undefined
                }}
              />
            </div>
            {totalPlanned > 0 && (
              <div
                className="text-[10px] font-mono text-dim pt-0.5"
                title="Planned guides and quizzes auto-activate as soon as you author them on disk"
              >
                Planned: {detail.progress.planned_guides}g · {detail.progress.planned_quizzes}q
              </div>
            )}
          </div>

          {/* Quick Action */}
          {detail.units.length > 0 && !trackComplete && (
            <button
              type="button"
              className="btn btn-primary w-full"
              onClick={() => studio.curriculum.jumpToNextIncompleteUnit()}
            >
              Jump to Next Incomplete Unit →
            </button>
          )}

          {/* Description */}
          {detail.description && (
            <div className="flex flex-col gap-1">
              <span className="field-label">Description</span>
              <MarkdownView
                source={detail.description}
                className="qst-prose text-[12px] text-muted bg-card/60 border border-border-subtle rounded px-2.5 py-2"
              />
            </div>
          )}

          {/* Metadata */}
          {(detail.timeline || detail.target_outcome || detail.profile) && (
            <div className="flex flex-col gap-1.5">
              <span className="field-label">Track Details</span>
              <div className="bg-card border border-border rounded px-2.5 py-2 flex flex-col gap-2 text-[11px]">
                {detail.timeline && (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[9px] font-bold uppercase tracking-[0.4px] text-dim">
                      Timeline
                    </span>
                    <span className="text-body">{detail.timeline}</span>
                  </div>
                )}
                {detail.target_outcome && (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[9px] font-bold uppercase tracking-[0.4px] text-dim">
                      Target Outcome
                    </span>
                    <span className="text-body">{detail.target_outcome}</span>
                  </div>
                )}
                {detail.profile && (
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[9px] font-bold uppercase tracking-[0.4px] text-dim">
                      Profile
                    </span>
                    <span className="text-muted">{detail.profile}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : studio.layout.activeCurriculumTab === 'resources' ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-4">
          {detail.resources.primary_spine.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="field-label">Primary Spine</span>
              <div className="flex flex-col gap-1.5">
                {detail.resources.primary_spine.map((res, idx) => (
                  <div
                    key={`${res.title}-${idx}`}
                    className="bg-card border border-border rounded px-2.5 py-2 flex flex-col gap-0.5 text-[11.5px]"
                  >
                    {res.url ? (
                      <button
                        type="button"
                        className="text-left bg-transparent border-none p-0 text-status-info hover:underline font-medium text-[11.5px] cursor-pointer"
                        onClick={() => void studio.curriculum.openExternalLink(res.url)}
                      >
                        {res.title} ↗
                      </button>
                    ) : (
                      <span className="font-medium text-main">{res.title}</span>
                    )}
                    {res.note && (
                      <span className="text-[10.5px] text-dim leading-snug">{res.note}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {detail.resources.triage.map((tr, ti) => (
            <div key={`${tr.source}-${ti}`} className="flex flex-col gap-1.5">
              <div className="flex flex-col gap-0.5">
                <span className="field-label">Triage: {tr.source}</span>
                {tr.path && (
                  <span className="text-[9.5px] font-mono text-dim truncate" title={tr.path}>
                    {tr.path}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1">
                {tr.rows.map((row, ri) => {
                  const prio = (row.priority || '').toLowerCase();
                  const badgeStyle = TRIAGE_BADGE_STYLES[prio] || TRIAGE_BADGE_STYLES.skip;
                  return (
                    <div
                      key={`${row.section}-${ri}`}
                      className="bg-card border border-border-subtle rounded px-2.5 py-2 flex flex-col gap-1 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-main">{row.section}</span>
                        <span
                          className={`inline-block text-[8.5px] font-bold uppercase tracking-[0.4px] px-1.5 py-0.5 rounded border shrink-0 ${badgeStyle}`}
                        >
                          {row.priority}
                        </span>
                      </div>
                      {row.note && (
                        <div className="text-[10.5px] text-muted leading-snug">{row.note}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <span className="field-label">Capstone Sign-Off</span>
              <span className="text-[10.5px] text-dim">
                Verify readiness gates before moving to the next track.
              </span>
            </div>
            <span
              className={`text-[10.5px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                signoffComplete
                  ? 'bg-status-success/15 text-status-success border-status-success/35'
                  : 'bg-card text-main border-border'
              }`}
            >
              {detail.progress.signoff_completed}/{detail.progress.signoff_total}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {detail.signoff_checklist.map((item) => (
              <label
                key={item.id}
                className="flex items-start gap-2 px-2.5 py-2 rounded bg-card/70 border border-border-subtle hover:border-border transition-colors duration-75 cursor-pointer text-[11.5px]"
              >
                <input
                  type="checkbox"
                  checked={item.completed}
                  onChange={(e) =>
                    void studio.curriculum.toggleCurriculumCheck(item.check_key, e.target.checked)
                  }
                  className="mt-0.5 accent-status-success cursor-pointer shrink-0"
                />
                <span
                  className={`leading-relaxed qst-inline-md ${
                    item.completed ? 'line-through text-dim' : 'text-body'
                  }`}
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdownWithLatex(item.text, true)
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});

export default CurriculumInspector;
