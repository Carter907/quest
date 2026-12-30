import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstBackend, useQstStore } from '../../backend';
import { renderMarkdownWithLatex } from '../../markdown';
import { curriculumImageDir } from '../shared/ImageSourceDir';
import MarkdownView from '../shared/MarkdownView';

const TRIAGE_BADGE_STYLES: Record<string, string> = {
  skip: 'text-dim',
  skim: 'text-status-warn',
  selective: 'text-status-info',
  use: 'text-status-success'
};

export interface CurriculumInspectorProps {
  editorSlot?: ReactNode;
  hasResourcesOverride?: boolean;
  hasSignoffOverride?: boolean;
}

const CurriculumInspector = observer(function CurriculumInspector({
  editorSlot,
  hasResourcesOverride,
  hasSignoffOverride
}: CurriculumInspectorProps) {
  const studio = useQstStore();
  const backend = useQstBackend();
  const detail = studio.curriculum.selectedCurriculum;

  const hasResources =
    hasResourcesOverride ??
    Boolean(
      detail &&
        ((detail.resources?.primary_spine?.length || 0) > 0 ||
          (detail.resources?.triage?.length || 0) > 0)
    );
  const hasSignoff =
    hasSignoffOverride ?? Boolean(detail && detail.signoff_checklist.length > 0);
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
      {/* Editorial Tabbed Header (mirrors NodeInspector) */}
      <div className="h-10 px-2.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="editorial-tab-group border-b-0 h-full items-end">
          <button
            type="button"
            className={`editorial-tab h-full ${
              studio.layout.activeCurriculumTab === 'overview' ? 'is-active' : ''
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
              className={`editorial-tab h-full ${
                studio.layout.activeCurriculumTab === 'resources' ? 'is-active' : ''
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
              className={`editorial-tab h-full ${
                studio.layout.activeCurriculumTab === 'signoff' ? 'is-active' : ''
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
          className="bg-transparent border-0 border-b border-transparent text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-none hover:text-main hover:border-b-border-focus"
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
      ) : editorSlot ? (
        editorSlot
      ) : studio.layout.activeCurriculumTab === 'overview' ? (
        <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-3">
          {/* Track Summary Card */}
          <div className="bg-card border border-border rounded-[2px] px-3 py-2.5 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <h3 className="m-0 font-serif text-[15px] font-semibold text-main leading-snug">
                {detail.title}
              </h3>
              {trackComplete && (
                <span className="text-[9.5px] font-mono font-semibold uppercase tracking-[0.06em] text-status-success shrink-0">
                  ✓ Complete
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
              <span
                className={
                  trackComplete ? 'text-status-success font-semibold' : 'text-main font-semibold'
                }
              >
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
                title="Planned guides and quizzes not yet published"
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
                imageDir={curriculumImageDir(detail.folder_path)}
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

          {/* Tags */}
          {detail.tags && detail.tags.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="field-label">Tags ({detail.tags.length})</span>
              <div className="flex flex-wrap gap-1">
                {detail.tags.map((tag) => (
                  <span
                    key={tag}
                    className="bg-card border border-border rounded-[4px] px-2 py-0.5 text-[11px] text-muted"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : studio.layout.activeCurriculumTab === 'resources' ? (
        <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-4">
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
                      backend.openExternalUrl ? (
                        <button
                          type="button"
                          className="text-left bg-transparent border-none p-0 text-main underline decoration-dim underline-offset-[3px] hover:decoration-main font-medium text-[11.5px] cursor-pointer"
                          onClick={() => void backend.openExternalUrl?.(res.url)}
                        >
                          {res.title} ↗
                        </button>
                      ) : (
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-main underline decoration-dim underline-offset-[3px] hover:decoration-main font-medium text-[11.5px]"
                        >
                          {res.title} ↗
                        </a>
                      )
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
                          className={`inline-block font-mono text-[9.5px] font-semibold uppercase tracking-[0.06em] shrink-0 ${badgeStyle}`}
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
        <div className="flex-1 overflow-y-auto p-3 pb-[calc(12px+var(--corner-space))] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <span className="field-label">Capstone Sign-Off</span>
              <span className="text-[10.5px] text-dim">
                Verify readiness gates before moving to the next track.
              </span>
            </div>
            <span
              className={`text-[10.5px] font-mono font-semibold shrink-0 ${
                signoffComplete ? 'text-status-success' : 'text-muted'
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
                    studio.curriculum.toggleCurriculumCheck(item.check_key, e.target.checked)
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
