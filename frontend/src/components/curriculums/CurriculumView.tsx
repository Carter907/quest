import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import { renderMarkdownWithLatex } from '../../markdown';

function InlineMarkdown({ text, className = '' }: { text: string; className?: string }) {
  return (
    <span
      className={`qst-inline-md ${className}`}
      dangerouslySetInnerHTML={{ __html: renderMarkdownWithLatex(text, true) }}
    />
  );
}

function StageHeader({ step, title }: { step: string; title: string }) {
  return (
    <div className="flex items-center gap-2 pb-1.5 border-b border-border-subtle">
      <span className="text-[9.5px] font-mono font-bold uppercase tracking-[0.5px] px-1.5 py-0.5 rounded bg-card border border-border text-dim">
        {step}
      </span>
      <h2 className="m-0 text-[13px] font-semibold text-main tracking-[-0.1px]">{title}</h2>
    </div>
  );
}

const CurriculumView = observer(function CurriculumView() {
  const detail = studio.selectedCurriculum;
  const unit = studio.selectedCurriculumUnit;
  const error = studio.curriculumsError;

  const [hideCompleted, setHideCompleted] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Scroll back to top whenever switching active unit
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [detail?.id, unit?.id]);

  function copyText(key: string, value: string) {
    if (!value) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? '' : curr));
      }, 1500);
    }
  }

  if (error) {
    return (
      <main className="flex-1 bg-primary overflow-y-auto p-6 min-w-0">
        <div className="max-w-3xl mx-auto bg-surface border border-danger/40 rounded-[6px] p-5 flex flex-col gap-3">
          <div className="text-sm font-semibold text-danger">Failed to load curriculums</div>
          <pre className="m-0 text-xs text-muted bg-card border border-border rounded p-3 whitespace-pre-wrap font-mono">
            {error}
          </pre>
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void studio.reloadCurriculums()}
            >
              Retry Reload
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
        <div className="max-w-md text-center flex flex-col gap-2">
          <div className="text-sm font-semibold text-main">No Curriculum Selected</div>
          <p className="m-0 text-xs text-dim leading-relaxed">
            Add YAML tracks under <code className="text-muted">curriculums/*.yaml</code> to plan
            weekly units, readings, linked guides, standalone quizzes, and mastery sign-offs.
          </p>
        </div>
      </main>
    );
  }

  if (!unit) {
    return (
      <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
        <div className="max-w-md text-center flex flex-col gap-2">
          <div className="text-sm font-semibold text-main">{detail.title}</div>
          <p className="m-0 text-xs text-dim leading-relaxed">
            This curriculum has no units defined yet.
          </p>
        </div>
      </main>
    );
  }

  const unitIndex = detail.units.findIndex((u) => u.id === unit.id);
  const prevUnit = unitIndex > 0 ? detail.units[unitIndex - 1] : null;
  const nextUnit =
    unitIndex >= 0 && unitIndex < detail.units.length - 1 ? detail.units[unitIndex + 1] : null;

  const up = unit.progress;
  const unitComplete = up.total > 0 && up.percent === 100;

  const visibleGuides = hideCompleted
    ? unit.guides.filter((g) => g.status === 'planned' || !g.completed)
    : unit.guides;
  const visibleReadings = hideCompleted
    ? unit.readings.filter((r) => !r.completed)
    : unit.readings;
  const visibleQuizzes = hideCompleted
    ? unit.quizzes.filter((q) => q.status === 'planned' || !q.completed)
    : unit.quizzes;
  const visibleProjects = hideCompleted
    ? unit.projects.filter((p) => !p.completed)
    : unit.projects;
  const visibleCriteria = hideCompleted
    ? unit.done_criteria.filter((c) => !c.completed)
    : unit.done_criteria;

  const hasLearnStage =
    Boolean(unit.goal) ||
    unit.topics.length > 0 ||
    unit.guides.length > 0 ||
    unit.readings.length > 0 ||
    unit.materials.length > 0;
  const hasPracticeStage = unit.quizzes.length > 0 || unit.projects.length > 0;
  const hasVerifyStage = unit.done_criteria.length > 0;

  return (
    <main className="flex-1 bg-primary flex flex-col overflow-hidden min-w-0">
      {/* Sticky Unit Header (mirrors GuideViewer header) */}
      <div className="bg-surface border-b border-border shrink-0">
        <div className="px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.4px] px-1.5 py-0.5 rounded bg-card border border-border text-dim shrink-0">
              Unit {unitIndex + 1}/{detail.units.length}
            </span>
            <h1 className="m-0 text-[15px] font-semibold tracking-[-0.2px] text-main truncate">
              {unit.title}
            </h1>
            {unit.time_budget && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-border text-dim shrink-0">
                {unit.time_budget}
              </span>
            )}
            <span
              className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${
                unitComplete
                  ? 'bg-status-success/15 text-status-success border-status-success/35'
                  : 'bg-card text-muted border-border'
              }`}
              title={`${up.completed} of ${up.total} required items complete`}
            >
              {up.completed}/{up.total} · {up.percent}%
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              className={`btn btn-secondary btn-sm ${hideCompleted ? 'btn-active-toggle' : ''}`}
              onClick={() => setHideCompleted((prev) => !prev)}
              title="Toggle hiding completed checklist items"
            >
              {hideCompleted ? 'Showing Remaining' : 'Hide Completed'}
            </button>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void studio.reloadCurriculums()}
              title="Reload curriculums from disk"
            >
              Reload
            </button>
          </div>
        </div>

        {/* Full-bleed thin unit progress bar */}
        <div className="h-[2px] w-full bg-border-subtle overflow-hidden">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${up.percent}%`,
              backgroundColor: unitComplete ? '#3fb950' : 'var(--accent-white)'
            }}
          />
        </div>
      </div>

      {/* Scrollable Active Unit Body */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-[820px] mx-auto px-5 py-5 flex flex-col gap-6">
          {/* STAGE 1: LEARN */}
          {hasLearnStage && (
            <section className="flex flex-col gap-4">
              <StageHeader step="01" title="Learn" />

              {/* Goal Callout */}
              {unit.goal && (
                <div className="bg-surface border border-border rounded-[5px] px-3.5 py-2.5 text-[12.5px] text-body leading-relaxed">
                  <span className="text-[9.5px] font-bold uppercase tracking-[0.5px] text-dim mr-2">
                    Goal
                  </span>
                  <InlineMarkdown text={unit.goal} />
                </div>
              )}

              {/* Topics */}
              {unit.topics.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">Topics</span>
                  <ul className="m-0 pl-4 flex flex-col gap-1 text-[12px] text-body list-disc">
                    {unit.topics.map((topic, ti) => (
                      <li key={ti} className="leading-relaxed">
                        <InlineMarkdown text={topic} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Graph Guides */}
              {unit.guides.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="field-label">
                    Graph Guides ({up.guides_available} linked
                    {up.guides_planned > 0 ? ` · ${up.guides_planned} planned` : ''})
                  </span>
                  {visibleGuides.length === 0 ? (
                    <div className="text-[11px] text-dim italic">
                      All linked guides in this unit are marked reviewed.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {visibleGuides.map((g) => {
                        if (g.status === 'planned') {
                          return (
                            <span
                              key={g.id}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-card/40 border border-dashed border-border-focus text-[11px] text-dim"
                              title={
                                g.suggested_path
                                  ? `Planned guide — suggested path: ${g.suggested_path}`
                                  : 'Planned guide (not yet authored on disk)'
                              }
                            >
                              <span>{g.title}</span>
                              <span className="text-[8.5px] uppercase font-bold tracking-[0.4px] px-1 rounded bg-tint text-dim">
                                Planned
                              </span>
                            </span>
                          );
                        }

                        const hasItems = g.item_count > 0;
                        const guideMastered = hasItems && g.mastered_count === g.item_count;

                        return (
                          <div
                            key={g.id}
                            className="inline-flex items-center rounded bg-surface border border-border hover:border-border-focus transition-colors duration-100 overflow-hidden"
                          >
                            <button
                              type="button"
                              className={`px-1.5 py-1 bg-transparent border-none border-r border-border-subtle text-[10px] cursor-pointer ${
                                g.completed
                                  ? 'text-status-success'
                                  : 'text-dim hover:text-main'
                              }`}
                              onClick={() =>
                                void studio.toggleCurriculumCheck(g.check_key, !g.completed)
                              }
                              title={g.completed ? 'Mark guide unreviewed' : 'Mark guide reviewed'}
                            >
                              {g.completed ? '✓' : '○'}
                            </button>
                            <button
                              type="button"
                              className="inline-flex items-center gap-1.5 px-2 py-1 bg-transparent border-none text-[11px] text-main hover:text-accent cursor-pointer"
                              onClick={() => void studio.openCurriculumGuide(g.id)}
                              title={`Open guide "${g.id}" (${g.scope}, ${g.line_count} lines)`}
                            >
                              <span className="font-medium">{g.title}</span>
                              {g.scope && (
                                <span className="text-[8.5px] uppercase font-semibold text-dim">
                                  {g.scope}
                                </span>
                              )}
                              {hasItems && (
                                <span
                                  className={`text-[9px] font-mono px-1 rounded ${
                                    guideMastered
                                      ? 'bg-status-success/15 text-status-success'
                                      : 'bg-card text-muted'
                                  }`}
                                >
                                  {g.mastered_count}/{g.item_count}
                                </span>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Readings */}
              {unit.readings.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">
                    Readings ({up.readings_completed}/{up.readings_total} required)
                  </span>
                  {visibleReadings.length === 0 ? (
                    <div className="text-[11px] text-dim italic">
                      All readings in this unit are complete.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {visibleReadings.map((r) => (
                        <label
                          key={r.id}
                          className="flex items-start justify-between gap-2.5 px-2.5 py-1.5 rounded bg-surface border border-border-subtle hover:border-border transition-colors duration-75 cursor-pointer"
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={r.completed}
                              onChange={(e) =>
                                void studio.toggleCurriculumCheck(r.check_key, e.target.checked)
                              }
                              className="mt-0.5 accent-status-success cursor-pointer shrink-0"
                            />
                            <div className="flex flex-col gap-0.5 min-w-0">
                              {r.url ? (
                                <button
                                  type="button"
                                  className={`text-left bg-transparent border-none p-0 text-[12px] cursor-pointer hover:underline ${
                                    r.completed
                                      ? 'line-through text-dim'
                                      : 'text-status-info'
                                  }`}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    void studio.openExternalLink(r.url);
                                  }}
                                >
                                  <InlineMarkdown text={r.title} /> ↗
                                </button>
                              ) : (
                                <span
                                  className={`text-[12px] ${
                                    r.completed ? 'line-through text-dim' : 'text-body'
                                  }`}
                                >
                                  <InlineMarkdown text={r.title} />
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {r.source && (
                              <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-card border border-border text-dim">
                                {r.source}
                              </span>
                            )}
                            {r.optional && (
                              <span className="text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded bg-tint border border-border text-dim">
                                Optional
                              </span>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Study Materials */}
              {unit.materials.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">Study Materials</span>
                  <div className="flex flex-wrap gap-1.5">
                    {unit.materials.map((m, mi) => {
                      const copyKey = `mat-${unit.id}-${mi}`;
                      return (
                        <div
                          key={`${m.path}-${mi}`}
                          className="inline-flex items-center rounded bg-surface border border-border overflow-hidden text-[11px]"
                        >
                          <button
                            type="button"
                            disabled={!m.exists}
                            className={`px-2.5 py-1 bg-transparent border-none text-[11px] flex items-center gap-1.5 ${
                              m.exists
                                ? 'text-status-info hover:bg-card-hover cursor-pointer'
                                : 'text-dim cursor-not-allowed'
                            }`}
                            onClick={() => void studio.openCurriculumMaterial(m.path)}
                            title={m.exists ? `Open ${m.path}` : `Missing file: ${m.path}`}
                          >
                            <span>{m.title}</span>
                            {m.exists ? (
                              <span className="text-[10px]">↗</span>
                            ) : (
                              <span className="text-[9px] uppercase text-dim">(Missing)</span>
                            )}
                          </button>
                          <button
                            type="button"
                            className="px-2 py-1 bg-card border-none border-l border-border text-[9.5px] text-dim hover:text-main cursor-pointer"
                            onClick={() => copyText(copyKey, m.path)}
                            title={`Copy path: ${m.path}`}
                          >
                            {copiedKey === copyKey ? 'Copied!' : 'Copy Path'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* STAGE 2: PRACTICE & BUILD */}
          {hasPracticeStage && (
            <section className="flex flex-col gap-4">
              <StageHeader step="02" title="Practice & Build" />

              {/* Standalone Quizzes */}
              {unit.quizzes.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">
                    Standalone Quizzes ({up.quizzes_available} linked
                    {up.quizzes_planned > 0 ? ` · ${up.quizzes_planned} planned` : ''})
                  </span>
                  {visibleQuizzes.length === 0 ? (
                    <div className="text-[11px] text-dim italic">
                      All linked quizzes in this unit are complete.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {visibleQuizzes.map((q) => {
                        if (q.status === 'planned') {
                          return (
                            <div
                              key={q.id}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded bg-card/40 border border-dashed border-border-focus text-[11.5px] text-dim"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="truncate">{q.title}</span>
                                {q.suggested_path && (
                                  <span className="text-[10px] font-mono text-dim/80 truncate">
                                    {q.suggested_path}
                                  </span>
                                )}
                              </div>
                              <span className="text-[8.5px] uppercase font-bold tracking-[0.4px] px-1.5 py-0.5 rounded bg-tint text-dim shrink-0">
                                Planned
                              </span>
                            </div>
                          );
                        }

                        const pct = Math.round((q.mastery_ratio || 0) * 100);
                        const thresholdPct = Math.round((q.mastery_threshold || 0.8) * 100);

                        return (
                          <div
                            key={q.id}
                            className="group flex items-center justify-between gap-2 px-3 py-2 rounded bg-surface border border-border hover:border-border-focus transition-colors duration-100"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={q.completed}
                                onChange={(e) =>
                                  void studio.toggleCurriculumCheck(q.check_key, e.target.checked)
                                }
                                disabled={q.auto_completed && !q.manual_completed}
                                title={
                                  q.auto_completed
                                    ? `Auto-completed at ≥${thresholdPct}% mastery`
                                    : 'Manually mark quiz complete'
                                }
                                className="accent-status-success cursor-pointer shrink-0"
                              />
                              <button
                                type="button"
                                className="flex items-center justify-between gap-2 flex-1 min-w-0 text-left bg-transparent border-none p-0 cursor-pointer"
                                onClick={() => void studio.openCurriculumQuiz(q.id)}
                                title={`Open quiz "${q.title}"`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className="text-[12px] font-medium text-main group-hover:text-status-info transition-colors truncate">
                                    {q.title}
                                  </span>
                                  {q.optional && (
                                    <span className="text-[9px] uppercase font-semibold px-1 py-px rounded bg-card border border-border text-dim shrink-0">
                                      Optional
                                    </span>
                                  )}
                                </span>
                                <span className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                      q.auto_completed
                                        ? 'bg-status-success/15 text-status-success border-status-success/35'
                                        : 'bg-card text-muted border-border'
                                    }`}
                                    title={`Mastered ${q.mastered_count}/${q.item_count} (auto-completes at ${thresholdPct}%)`}
                                  >
                                    {q.mastered_count}/{q.item_count} · {pct}%
                                  </span>
                                  <span className="text-[11px] text-dim group-hover:text-main transition-colors">
                                    →
                                  </span>
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Mini-Projects */}
              {unit.projects.length > 0 && (
                <div className="flex flex-col gap-2">
                  <span className="field-label">Mini-Projects</span>
                  {visibleProjects.length === 0 ? (
                    <div className="text-[11px] text-dim italic">
                      All mini-projects in this unit are complete.
                    </div>
                  ) : (
                    visibleProjects.map((p) => {
                      const cmdEntries = Object.entries(p.commands || {});
                      return (
                        <div
                          key={p.id}
                          className="bg-surface border border-border rounded-[5px] p-3 flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={p.completed}
                                onChange={(e) =>
                                  void studio.toggleCurriculumCheck(p.check_key, e.target.checked)
                                }
                                className="mt-0.5 accent-status-success cursor-pointer shrink-0"
                              />
                              <span
                                className={`text-[12.5px] font-semibold ${
                                  p.completed ? 'line-through text-dim' : 'text-main'
                                }`}
                              >
                                {p.title}
                              </span>
                            </label>
                            {p.optional && (
                              <span className="text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded bg-card border border-border text-dim shrink-0">
                                Optional
                              </span>
                            )}
                          </div>

                          {p.summary && (
                            <div className="text-[11.5px] text-muted pl-5 leading-relaxed">
                              <InlineMarkdown text={p.summary} />
                            </div>
                          )}

                          {(p.path || cmdEntries.length > 0) && (
                            <div className="flex flex-wrap items-center gap-1.5 pl-5 pt-0.5">
                              {p.path && (
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1.5 text-[10.5px] font-mono px-2 py-0.5 rounded bg-card border border-border text-muted hover:border-border-focus hover:text-main cursor-pointer"
                                  onClick={() => copyText(`proj-path-${p.id}`, p.path)}
                                  title="Copy project path"
                                >
                                  <span>{p.path}</span>
                                  <span
                                    className={`text-[9px] font-sans ${
                                      p.exists ? 'text-status-success' : 'text-dim'
                                    }`}
                                  >
                                    {copiedKey === `proj-path-${p.id}`
                                      ? 'Copied!'
                                      : p.exists
                                        ? 'Exists'
                                        : 'Copy'}
                                  </span>
                                </button>
                              )}

                              {cmdEntries.map(([label, cmd]) => {
                                const key = `proj-cmd-${p.id}-${label}`;
                                return (
                                  <button
                                    key={label}
                                    type="button"
                                    className="inline-flex items-center gap-1.5 text-[10.5px] font-mono px-2 py-0.5 rounded bg-card border border-border text-body hover:border-border-focus cursor-pointer"
                                    onClick={() => copyText(key, cmd)}
                                    title={`Copy ${label} command`}
                                  >
                                    <span className="text-dim">{label}:</span>
                                    <span>{cmd}</span>
                                    {copiedKey === key && (
                                      <span className="text-[9px] font-sans text-status-success">
                                        Copied!
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          )}

          {/* STAGE 3: VERIFY */}
          {hasVerifyStage && (
            <section className="flex flex-col gap-3">
              <StageHeader step="03" title="Verify" />
              <div className="flex flex-col gap-1.5">
                <span className="field-label">
                  Done Criteria ({up.criteria_completed}/{up.criteria_total})
                </span>

              {visibleCriteria.length === 0 ? (
                <div className="text-[11px] text-dim italic">
                  All done criteria for this unit are checked off.
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {visibleCriteria.map((c) => (
                    <label
                      key={c.id}
                      className="flex items-start gap-2 px-2.5 py-2 rounded bg-surface border border-border-subtle hover:border-border transition-colors duration-75 cursor-pointer text-[12px]"
                    >
                      <input
                        type="checkbox"
                        checked={c.completed}
                        onChange={(e) =>
                          void studio.toggleCurriculumCheck(c.check_key, e.target.checked)
                        }
                        className="mt-0.5 accent-status-success cursor-pointer shrink-0"
                      />
                      <span
                        className={`leading-relaxed ${
                          c.completed ? 'line-through text-dim' : 'text-body'
                        }`}
                      >
                        <InlineMarkdown text={c.text} />
                      </span>
                    </label>
                  ))}
                </div>
              )}
              </div>
            </section>
          )}

          {/* Bottom Unit Stepper Footer */}
          {detail.units.length > 1 && (
            <div className="flex items-center justify-between gap-3 pt-4 border-t border-border-subtle">
              {prevUnit ? (
                <button
                  type="button"
                  className="btn btn-secondary text-left"
                  onClick={() => studio.selectCurriculumUnit(prevUnit.id)}
                >
                  ← {prevUnit.title}
                </button>
              ) : (
                <div />
              )}

              {nextUnit ? (
                <button
                  type="button"
                  className="btn btn-primary text-right"
                  onClick={() => studio.selectCurriculumUnit(nextUnit.id)}
                >
                  Next: {nextUnit.title} →
                </button>
              ) : (
                detail.signoff_checklist.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      studio.activeCurriculumTab = 'signoff';
                      studio.curriculumInspectorOpen = true;
                    }}
                  >
                    Review Capstone Sign-Off →
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
});

export default CurriculumView;
