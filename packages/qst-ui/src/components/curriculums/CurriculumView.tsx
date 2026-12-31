import { useEffect, useRef, useState, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstBackend, useQstStore } from '../../backend';
import { renderMarkdownWithLatex } from '../../markdown';
import type { curriculum } from '../../models';
import {
  getUnitStages,
  partitionByPlanned,
  type CurriculumStageId
} from '../../stores/curriculumHelpers';
import { curriculumImageDir, useImageRewriter } from '../shared/ImageSourceDir';

const InlineMarkdown = observer(function InlineMarkdown({
  text,
  className = '',
  imageDir
}: {
  text: string;
  className?: string;
  /** Folder that images resolve against. Set only for fields whose images `packages/bundle` also copies. */
  imageDir?: string;
}) {
  const rewriteImages = useImageRewriter(imageDir);
  const html = renderMarkdownWithLatex(text, true);
  return (
    <span
      className={`qst-inline-md ${className}`}
      dangerouslySetInnerHTML={{ __html: imageDir === undefined ? html : rewriteImages(html) }}
    />
  );
});

function CollapsibleSection({
  title,
  meta,
  defaultOpen = true,
  resetKey,
  children
}: {
  title: string;
  meta?: string;
  defaultOpen?: boolean;
  resetKey: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  useEffect(() => {
    setOpen(defaultOpen);
  }, [resetKey, defaultOpen]);

  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        className="group flex items-center justify-between gap-2 w-full bg-transparent border-none p-0 text-left cursor-pointer"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className="text-[10px] w-3 text-center text-dim group-hover:text-main transition-colors shrink-0"
            aria-hidden="true"
          >
            {open ? '▾' : '▸'}
          </span>
          <span className="text-[11.5px] font-semibold uppercase tracking-[0.5px] text-muted group-hover:text-main transition-colors">
            {title}
          </span>
        </span>
        {meta && (
          <span className="text-[11px] font-mono text-dim shrink-0">{meta}</span>
        )}
      </button>

      {open && children}
    </section>
  );
}

function PlannedSubgroup({
  count,
  resetKey,
  children
}: {
  count: number;
  resetKey: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [resetKey]);

  if (count === 0) return null;

  return (
    <div className="bg-card/45 border-t border-border-subtle">
      <button
        type="button"
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2 bg-transparent border-none text-left cursor-pointer text-[11.5px] text-dim hover:text-muted transition-colors"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <span className="flex items-center gap-1.5">
          <span className="text-[10px] w-3 text-center" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          <span>Planned ({count})</span>
        </span>
        <span className="text-[10px] text-dim/80">Not yet published</span>
      </button>
      {open && (
        <div className="divide-y divide-border-subtle/70 border-t border-border-subtle/70">
          {children}
        </div>
      )}
    </div>
  );
}

function UnitSwitcher({
  units,
  activeUnitId,
  activeIndex,
  onSelect
}: {
  units: curriculum.CurriculumUnitDTO[];
  activeUnitId: string;
  activeIndex: number;
  onSelect: (unitId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (units.length <= 1) {
    return (
      <span className="text-[10.5px] font-mono font-semibold uppercase tracking-[0.4px] px-2 py-0.5 rounded bg-card border border-border text-dim shrink-0">
        Unit {activeIndex + 1}/{units.length}
      </span>
    );
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-[10.5px] font-mono font-semibold uppercase tracking-[0.4px] px-2 py-1 rounded bg-card border border-border text-muted hover:text-main hover:border-border-focus cursor-pointer transition-colors"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title="Switch curriculum unit"
      >
        <span>
          Unit {activeIndex + 1}/{units.length}
        </span>
        <span className="text-[9px] text-dim" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 w-[min(340px,80vw)] max-h-[340px] overflow-y-auto bg-surface border border-border rounded-[2px] shadow-[var(--shadow-drawer)] py-1 z-50"
        >
          {units.map((u, idx) => {
            const isSelected = u.id === activeUnitId;
            const complete = u.progress.total > 0 && u.progress.percent === 100;
            return (
              <button
                key={u.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 text-left border-none cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-selection text-main'
                    : 'bg-transparent text-body hover:bg-card-hover'
                }`}
                onClick={() => {
                  onSelect(u.id);
                  setOpen(false);
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-[10.5px] font-mono w-5 shrink-0 ${
                      complete ? 'text-status-success' : 'text-dim'
                    }`}
                  >
                    {complete ? '✓' : `${idx + 1}.`}
                  </span>
                  <span
                    className={`text-[12.5px] truncate ${
                      isSelected ? 'font-semibold text-main' : 'font-normal'
                    }`}
                  >
                    {u.title}
                  </span>
                </span>
                <span
                  className={`text-[10.5px] font-mono shrink-0 ${
                    complete ? 'text-status-success' : 'text-dim'
                  }`}
                >
                  {u.progress.percent}%
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface CurriculumViewProps {
  headerActions?: ReactNode;
  editorSlot?: ReactNode;
  emptySlot?: ReactNode;
  emptyUnitsSlot?: ReactNode;
  renderPlannedGuideAction?: (guide: curriculum.CurriculumGuideRefDTO) => ReactNode;
}

const CurriculumView = observer(function CurriculumView({
  headerActions,
  editorSlot,
  emptySlot,
  emptyUnitsSlot,
  renderPlannedGuideAction
}: CurriculumViewProps) {
  const studio = useQstStore();
  const backend = useQstBackend();
  const detail = studio.curriculum.selectedCurriculum;
  const unit = studio.curriculum.selectedCurriculumUnit;

  const [hideCompleted, setHideCompleted] = useState(false);
  const [activeStage, setActiveStage] = useState<CurriculumStageId>('learn');
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const stages = unit ? getUnitStages(unit) : [];
  const firstStageId: CurriculumStageId = stages[0]?.id ?? 'learn';
  const unitResetKey = `${detail?.id ?? ''}:${unit?.id ?? ''}`;

  useEffect(() => {
    setActiveStage(firstStageId);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [detail?.id, unit?.id, firstStageId]);

  function selectStage(stageId: CurriculumStageId) {
    setActiveStage(stageId);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }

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

  async function handleCopyLink() {
    if (!studio.copyCurrentLink) return;
    const ok = await studio.copyCurrentLink();
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1500);
    }
  }

  if (studio.curriculum.loadingCurriculum && !detail) {
    return (
      <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
        <div className="text-xs text-dim">Loading curriculum...</div>
      </main>
    );
  }

  if (!detail) {
    return (
      emptySlot ?? (
        <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
          <div className="max-w-md text-center flex flex-col items-center gap-2">
            <div className="text-sm font-semibold text-main">No Curriculum Selected</div>
            <p className="m-0 text-xs text-dim leading-relaxed">
              Select a curriculum track from the sidebar to explore units, guides, quizzes, and
              study materials.
            </p>
          </div>
        </main>
      )
    );
  }

  if (editorSlot) {
    return <>{editorSlot}</>;
  }

  if (!unit) {
    return (
      emptyUnitsSlot ?? (
        <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
          <div className="max-w-md text-center flex flex-col items-center gap-2">
            <div className="text-sm font-semibold text-main">{detail.title}</div>
            <p className="m-0 text-xs text-dim leading-relaxed">
              This curriculum has no units defined yet.
            </p>
          </div>
        </main>
      )
    );
  }

  const imageDir = curriculumImageDir(detail.folder_path);
  const unitIndex = detail.units.findIndex((u) => u.id === unit.id);
  const prevUnit = unitIndex > 0 ? detail.units[unitIndex - 1] : null;
  const nextUnit =
    unitIndex >= 0 && unitIndex < detail.units.length - 1 ? detail.units[unitIndex + 1] : null;

  const up = unit.progress;
  const unitComplete = up.total > 0 && up.percent === 100;

  const effectiveStage = stages.some((s) => s.id === activeStage) ? activeStage : firstStageId;

  const { active: activeGuides, planned: plannedGuides } = partitionByPlanned(unit.guides);
  const { active: activeQuizzes, planned: plannedQuizzes } = partitionByPlanned(unit.quizzes);

  const visibleActiveGuides = hideCompleted
    ? activeGuides.filter((g) => !g.completed)
    : activeGuides;
  const visibleReadings = hideCompleted
    ? unit.readings.filter((r) => !r.completed)
    : unit.readings;
  const visibleActiveQuizzes = hideCompleted
    ? activeQuizzes.filter((q) => !q.completed)
    : activeQuizzes;
  const visibleProjects = hideCompleted
    ? unit.projects.filter((p) => !p.completed)
    : unit.projects;
  const visibleCriteria = hideCompleted
    ? unit.done_criteria.filter((c) => !c.completed)
    : unit.done_criteria;

  const guidesCompletedCount = activeGuides.filter((g) => g.completed).length;

  return (
    <main className="flex-1 bg-primary flex flex-col overflow-hidden min-w-0">
      {/* Sticky Unit Header */}
      <div className="bg-surface border-b border-border shrink-0">
        <div className="px-5 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
            <UnitSwitcher
              units={detail.units}
              activeUnitId={unit.id}
              activeIndex={unitIndex}
              onSelect={(id) => studio.curriculum.selectCurriculumUnit(id)}
            />
            <h1 className="m-0 font-serif text-[18px] font-semibold tracking-[-0.015em] text-main truncate">
              {unit.title}
            </h1>
            {unit.time_budget && (
              <span className="text-[10.5px] font-mono text-dim shrink-0">
                {unit.time_budget}
              </span>
            )}
            <span
              className={`text-[10.5px] font-mono font-medium shrink-0 ${
                unitComplete ? 'text-status-success' : 'text-muted'
              }`}
              title={`${up.completed} of ${up.total} required items complete`}
            >
              {up.completed}/{up.total} · {up.percent}%
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions ?? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleCopyLink()}
                title="Copy shareable link to this curriculum unit"
              >
                {copiedLink ? 'Copied!' : 'Copy Link'}
              </button>
            )}
          </div>
        </div>

        {/* Full-bleed thin unit progress bar */}
        <div className="h-[2px] w-full bg-border-subtle overflow-hidden">
          <div
            className="h-full transition-all duration-300"
            style={{
              width: `${up.percent}%`,
              backgroundColor: unitComplete ? 'var(--color-status-success)' : 'var(--color-accent)'
            }}
          />
        </div>
      </div>

      {/* Scrollable Active Unit Body */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto min-h-0">
        <div className="max-w-[820px] mx-auto px-6 pt-6 pb-[calc(24px+var(--corner-space))] flex flex-col gap-6">
          {/* Pinned Goal Callout */}
          {unit.goal && (
            <div className="bg-surface border border-border border-l-2 border-l-accent/60 rounded-[6px] px-4 py-3 text-[13px] text-body leading-relaxed">
              <span className="text-[10px] font-bold uppercase tracking-[0.5px] text-dim mr-2.5">
                Goal
              </span>
              <InlineMarkdown text={unit.goal} imageDir={imageDir} />
            </div>
          )}

          {/* Stage Tabs + Hide Completed Toggle */}
          {stages.length > 0 && (
            <div className="flex items-center justify-between gap-3 border-b border-border flex-wrap">
              <div role="tablist" aria-label="Unit stages" className="flex items-center gap-1 -mb-px">
                {stages.map((stage) => {
                  const isActive = stage.id === effectiveStage;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      className={`inline-flex items-center gap-2 px-3.5 py-2.5 bg-transparent border-0 border-b-2 text-[13px] cursor-pointer transition-colors ${
                        isActive
                          ? 'border-b-accent text-main font-semibold'
                          : 'border-b-transparent text-muted font-medium hover:text-main'
                      }`}
                      onClick={() => selectStage(stage.id)}
                    >
                      <span>{stage.label}</span>
                      {stage.total > 0 && (
                        <span
                          className={`text-[10.5px] font-mono leading-none ${
                            stage.isComplete
                              ? 'text-status-success font-semibold'
                              : isActive
                                ? 'text-muted'
                                : 'text-dim'
                          }`}
                        >
                          {stage.isComplete ? '✓' : `${stage.completed}/${stage.total}`}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className={`btn btn-secondary btn-sm mb-1.5 ${hideCompleted ? 'btn-active-toggle' : ''}`}
                onClick={() => setHideCompleted((prev) => !prev)}
                title="Toggle hiding completed checklist items"
              >
                {hideCompleted ? 'Showing Remaining' : 'Hide Completed'}
              </button>
            </div>
          )}

          {/* STAGE 1: LEARN */}
          {effectiveStage === 'learn' && stages.some((s) => s.id === 'learn') && (
            <div className="flex flex-col gap-6">
              {/* Topics (collapsed by default) */}
              {unit.topics.length > 0 && (
                <CollapsibleSection
                  title="Topics"
                  meta={`${unit.topics.length} ${unit.topics.length === 1 ? 'topic' : 'topics'}`}
                  defaultOpen={false}
                  resetKey={unitResetKey}
                >
                  <div className="bg-surface border border-border rounded-[6px] px-4 py-3">
                    <ul className="m-0 pl-4 flex flex-col gap-1.5 text-[13px] text-body list-disc">
                      {unit.topics.map((topic, ti) => (
                        <li key={ti} className="leading-relaxed">
                          <InlineMarkdown text={topic} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </CollapsibleSection>
              )}

              {/* Graph Guides */}
              {unit.guides.length > 0 && (
                <CollapsibleSection
                  title="Graph Guides"
                  meta={
                    activeGuides.length > 0
                      ? `${guidesCompletedCount}/${activeGuides.length} reviewed${
                          plannedGuides.length > 0 ? ` · ${plannedGuides.length} planned` : ''
                        }`
                      : `${plannedGuides.length} planned`
                  }
                  defaultOpen={true}
                  resetKey={unitResetKey}
                >
                  <div className="bg-surface border border-border rounded-[6px] overflow-hidden">
                    {activeGuides.length > 0 &&
                      (visibleActiveGuides.length === 0 ? (
                        <div className="px-4 py-3 text-[12px] text-dim italic">
                          All linked guides in this unit are marked reviewed.
                        </div>
                      ) : (
                        <div className="divide-y divide-border-subtle">
                          {visibleActiveGuides.map((g) => {
                            const hasItems = g.item_count > 0;
                            const guideMastered = hasItems && g.mastered_count === g.item_count;

                            return (
                              <div
                                key={g.id}
                                className="group flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-hover/60 transition-colors"
                              >
                                <input
                                  type="checkbox"
                                  checked={g.completed}
                                  onChange={(e) =>
                                    studio.curriculum.toggleCurriculumCheck(
                                      g.check_key,
                                      e.target.checked
                                    )
                                  }
                                  title={
                                    g.completed ? 'Mark guide unreviewed' : 'Mark guide reviewed'
                                  }
                                  className="accent-status-success cursor-pointer shrink-0"
                                />
                                <button
                                  type="button"
                                  className="flex items-center justify-between gap-3 flex-1 min-w-0 text-left bg-transparent border-none p-0 cursor-pointer"
                                  onClick={() => void studio.curriculum.openCurriculumGuide(g.id)}
                                  title={`Open guide "${g.id}" (${g.scope}, ${g.line_count} lines)`}
                                >
                                  <span
                                    className={`text-[13px] font-medium truncate transition-colors ${
                                      g.completed
                                        ? 'line-through text-dim'
                                        : 'text-main'
                                    }`}
                                  >
                                    {g.title}
                                  </span>
                                  <span className="flex items-center gap-2 shrink-0">
                                    {g.scope && (
                                      <span className="text-[10px] uppercase font-semibold tracking-[0.3px] text-dim">
                                        {g.scope}
                                      </span>
                                    )}
                                    {hasItems && (
                                      <span
                                        className={`text-[10.5px] font-mono ${
                                          guideMastered
                                            ? 'text-status-success font-medium'
                                            : 'text-dim'
                                        }`}
                                        title={`Mastered ${g.mastered_count} of ${g.item_count} questions`}
                                      >
                                        {g.mastered_count}/{g.item_count}
                                      </span>
                                    )}
                                    <span className="text-[12px] text-dim group-hover:text-main transition-colors">
                                      →
                                    </span>
                                  </span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ))}

                    <PlannedSubgroup count={plannedGuides.length} resetKey={unitResetKey}>
                      {plannedGuides.map((g) => (
                        <div
                          key={g.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2 text-[12px] text-dim"
                          title="Planned guide (not yet published)"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate">{g.title}</span>
                            {g.suggested_path && (
                              <span className="text-[10.5px] font-mono text-dim/75 truncate">
                                {g.suggested_path}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {renderPlannedGuideAction?.(g)}
                            <span className="text-[9px] uppercase font-bold tracking-[0.4px] px-1.5 py-0.5 rounded bg-tint text-dim shrink-0">
                              Planned
                            </span>
                          </div>
                        </div>
                      ))}
                    </PlannedSubgroup>
                  </div>
                </CollapsibleSection>
              )}

              {/* Readings */}
              {unit.readings.length > 0 && (
                <CollapsibleSection
                  title="Readings"
                  meta={`${up.readings_completed}/${up.readings_total} required`}
                  defaultOpen={true}
                  resetKey={unitResetKey}
                >
                  <div className="bg-surface border border-border rounded-[6px] overflow-hidden">
                    {visibleReadings.length === 0 ? (
                      <div className="px-4 py-3 text-[12px] text-dim italic">
                        All readings in this unit are complete.
                      </div>
                    ) : (
                      <div className="divide-y divide-border-subtle">
                        {visibleReadings.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-start justify-between gap-3 px-3.5 py-2.5 hover:bg-card-hover/60 transition-colors"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={r.completed}
                                onChange={(e) =>
                                  studio.curriculum.toggleCurriculumCheck(
                                    r.check_key,
                                    e.target.checked
                                  )
                                }
                                className="mt-1 accent-status-success cursor-pointer shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                {r.url ? (
                                  backend.openExternalUrl ? (
                                    <button
                                      type="button"
                                      className={`text-left bg-transparent border-none p-0 text-[13px] leading-snug cursor-pointer ${
                                        r.completed ? 'line-through text-dim' : 'text-main underline decoration-dim underline-offset-[3px] hover:decoration-main'
                                      }`}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        void backend.openExternalUrl?.(r.url);
                                      }}
                                    >
                                      <InlineMarkdown text={r.title} /> ↗
                                    </button>
                                  ) : (
                                    <a
                                      href={r.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`text-[13px] leading-snug ${
                                        r.completed ? 'line-through text-dim' : 'text-main underline decoration-dim underline-offset-[3px] hover:decoration-main'
                                      }`}
                                    >
                                      <InlineMarkdown text={r.title} /> ↗
                                    </a>
                                  )
                                ) : (
                                  <span
                                    className={`text-[13px] leading-snug ${
                                      r.completed ? 'line-through text-dim' : 'text-body'
                                    }`}
                                  >
                                    <InlineMarkdown text={r.title} />
                                  </span>
                                )}
                              </div>
                            </div>

                            {(r.source || r.optional) && (
                              <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                                {r.source && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-card border border-border text-dim">
                                    {r.source}
                                  </span>
                                )}
                                {r.optional && (
                                  <span className="text-[9.5px] uppercase font-semibold px-1.5 py-0.5 rounded bg-tint border border-border text-dim">
                                    Optional
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </CollapsibleSection>
              )}

              {/* Study Materials */}
              {unit.materials.length > 0 && (
                <CollapsibleSection
                  title="Study Materials"
                  meta={`${unit.materials.length} ${unit.materials.length === 1 ? 'file' : 'files'}`}
                  defaultOpen={true}
                  resetKey={unitResetKey}
                >
                  <div className="bg-surface border border-border rounded-[6px] divide-y divide-border-subtle overflow-hidden">
                    {unit.materials.map((m, mi) => {
                      const materialUrl =
                        m.exists && m.data_path
                          ? studio.curriculum.resolveMaterialUrl(m.data_path)
                          : '';
                      return (
                        <div
                          key={`${m.path}-${mi}`}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-card-hover/60 transition-colors"
                        >
                          {backend.openMaterial ? (
                            <button
                              type="button"
                              disabled={!m.exists}
                              className={`flex items-center gap-2 min-w-0 text-left bg-transparent border-none p-0 text-[13px] ${
                                m.exists
                                  ? 'text-main cursor-pointer'
                                  : 'text-dim cursor-not-allowed'
                              }`}
                              onClick={() => void backend.openMaterial?.(m)}
                              title={m.exists ? `Open ${m.path}` : `Missing file: ${m.path}`}
                            >
                              <span className={`truncate ${m.exists ? 'underline decoration-dim underline-offset-[3px] hover:decoration-main' : ''}`}>{m.title}</span>
                              {m.exists ? (
                                <span className="text-[11px] shrink-0">↗</span>
                              ) : (
                                <span className="text-[10px] uppercase text-dim shrink-0">
                                  (Missing)
                                </span>
                              )}
                            </button>
                          ) : materialUrl ? (
                            <a
                              href={materialUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 min-w-0 text-[13px] text-main"
                              title={`Open ${m.title} in new tab`}
                            >
                              <span className="truncate underline decoration-dim underline-offset-[3px] hover:decoration-main">{m.title}</span>
                              <span className="text-[11px] shrink-0">↗</span>
                            </a>
                          ) : (
                            <span
                              className="flex items-center gap-2 min-w-0 text-[13px] text-dim"
                              title={`Unavailable on web: ${m.path}`}
                            >
                              <span className="truncate">{m.title}</span>
                              <span className="text-[10px] uppercase text-dim shrink-0">
                                (Unavailable)
                              </span>
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </CollapsibleSection>
              )}
            </div>
          )}

          {/* STAGE 2: PRACTICE */}
          {effectiveStage === 'practice' && stages.some((s) => s.id === 'practice') && (
            <div className="flex flex-col gap-6">
              {/* Standalone Quizzes */}
              {unit.quizzes.length > 0 && (
                <CollapsibleSection
                  title="Standalone Quizzes"
                  meta={
                    activeQuizzes.length > 0
                      ? `${up.quizzes_completed}/${up.quizzes_total} complete${
                          plannedQuizzes.length > 0 ? ` · ${plannedQuizzes.length} planned` : ''
                        }`
                      : `${plannedQuizzes.length} planned`
                  }
                  defaultOpen={true}
                  resetKey={unitResetKey}
                >
                  <div className="bg-surface border border-border rounded-[6px] overflow-hidden">
                    {activeQuizzes.length > 0 &&
                      (visibleActiveQuizzes.length === 0 ? (
                        <div className="px-4 py-3 text-[12px] text-dim italic">
                          All linked quizzes in this unit are complete.
                        </div>
                      ) : (
                        <div className="divide-y divide-border-subtle">
                          {visibleActiveQuizzes.map((q) => {
                            const pct = Math.round((q.mastery_ratio || 0) * 100);
                            const thresholdPct = Math.round((q.mastery_threshold || 0.8) * 100);

                            return (
                              <div
                                key={q.id}
                                className="group flex items-center gap-3 px-3.5 py-2.5 hover:bg-card-hover/60 transition-colors"
                              >
                                <input
                                  type="checkbox"
                                  checked={q.completed}
                                  onChange={(e) =>
                                    studio.curriculum.toggleCurriculumCheck(
                                      q.check_key,
                                      e.target.checked
                                    )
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
                                  className="flex items-center justify-between gap-3 flex-1 min-w-0 text-left bg-transparent border-none p-0 cursor-pointer"
                                  onClick={() => void studio.curriculum.openCurriculumQuiz(q.id)}
                                  title={`Open quiz "${q.title}"`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`text-[13px] font-medium truncate transition-colors ${
                                        q.completed
                                          ? 'line-through text-dim'
                                          : 'text-main'
                                      }`}
                                    >
                                      {q.title}
                                    </span>
                                    {q.optional && (
                                      <span className="text-[9.5px] font-mono uppercase tracking-[0.06em] text-dim shrink-0">
                                        optional
                                      </span>
                                    )}
                                  </span>
                                  <span className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`text-[10.5px] font-mono ${
                                        q.auto_completed
                                          ? 'text-status-success font-medium'
                                          : 'text-dim'
                                      }`}
                                      title={`Mastered ${q.mastered_count}/${q.item_count} (auto-completes at ${thresholdPct}%)`}
                                    >
                                      {q.mastered_count}/{q.item_count} · {pct}%
                                    </span>
                                    <span className="text-[12px] text-dim group-hover:text-main transition-colors">
                                      →
                                    </span>
                                  </span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ))}

                    <PlannedSubgroup count={plannedQuizzes.length} resetKey={unitResetKey}>
                      {plannedQuizzes.map((q) => (
                        <div
                          key={q.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2 text-[12px] text-dim"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="truncate">{q.title}</span>
                            {q.suggested_path && (
                              <span className="text-[10.5px] font-mono text-dim/75 truncate">
                                {q.suggested_path}
                              </span>
                            )}
                          </div>
                          <span className="text-[9px] uppercase font-bold tracking-[0.4px] px-1.5 py-0.5 rounded bg-tint text-dim shrink-0">
                            Planned
                          </span>
                        </div>
                      ))}
                    </PlannedSubgroup>
                  </div>
                </CollapsibleSection>
              )}

              {/* Mini-Projects */}
              {unit.projects.length > 0 && (
                <CollapsibleSection
                  title="Mini-Projects"
                  meta={`${up.projects_completed}/${up.projects_total} required`}
                  defaultOpen={true}
                  resetKey={unitResetKey}
                >
                  {visibleProjects.length === 0 ? (
                    <div className="bg-surface border border-border rounded-[6px] px-4 py-3 text-[12px] text-dim italic">
                      All mini-projects in this unit are complete.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {visibleProjects.map((p) => {
                        const cmdEntries = Object.entries(p.commands || {});
                        return (
                          <div
                            key={p.id}
                            className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-2.5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={p.completed}
                                  onChange={(e) =>
                                    studio.curriculum.toggleCurriculumCheck(
                                      p.check_key,
                                      e.target.checked
                                    )
                                  }
                                  className="mt-1 accent-status-success cursor-pointer shrink-0"
                                />
                                <span
                                  className={`text-[13.5px] font-semibold leading-snug ${
                                    p.completed ? 'line-through text-dim' : 'text-main'
                                  }`}
                                >
                                  {p.title}
                                </span>
                              </label>
                              {p.optional && (
                                <span className="text-[9.5px] uppercase font-semibold px-1.5 py-0.5 rounded bg-card border border-border text-dim shrink-0">
                                  Optional
                                </span>
                              )}
                            </div>

                            {p.summary && (
                              <div className="text-[12.5px] text-muted pl-6 leading-relaxed">
                                <InlineMarkdown text={p.summary} imageDir={imageDir} />
                              </div>
                            )}

                            {(p.path || cmdEntries.length > 0) && (
                              <div className="flex flex-wrap items-center gap-2 pl-6 pt-0.5">
                                {p.path && (
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded bg-card border border-border text-muted hover:border-border-focus hover:text-main cursor-pointer transition-colors"
                                    onClick={() => copyText(`proj-path-${p.id}`, p.path)}
                                    title="Copy project path"
                                  >
                                    <span>{p.path}</span>
                                    <span className="text-[9.5px] font-sans text-dim">
                                      {copiedKey === `proj-path-${p.id}` ? 'Copied!' : 'Copy'}
                                    </span>
                                  </button>
                                )}

                                {cmdEntries.map(([label, cmd]) => {
                                  const key = `proj-cmd-${p.id}-${label}`;
                                  return (
                                    <button
                                      key={label}
                                      type="button"
                                      className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded bg-card border border-border text-body hover:border-border-focus cursor-pointer transition-colors"
                                      onClick={() => copyText(key, cmd)}
                                      title={`Copy ${label} command`}
                                    >
                                      <span className="text-dim">{label}:</span>
                                      <span>{cmd}</span>
                                      {copiedKey === key && (
                                        <span className="text-[9.5px] font-sans text-status-success">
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
                      })}
                    </div>
                  )}
                </CollapsibleSection>
              )}
            </div>
          )}

          {/* STAGE 3: VERIFY */}
          {effectiveStage === 'verify' && stages.some((s) => s.id === 'verify') && (
            <div className="flex flex-col gap-6">
              <CollapsibleSection
                title="Done Criteria"
                meta={`${up.criteria_completed}/${up.criteria_total} complete`}
                defaultOpen={true}
                resetKey={unitResetKey}
              >
                <div className="bg-surface border border-border rounded-[6px] overflow-hidden">
                  {visibleCriteria.length === 0 ? (
                    <div className="px-4 py-3 text-[12px] text-dim italic">
                      All done criteria for this unit are checked off.
                    </div>
                  ) : (
                    <div className="divide-y divide-border-subtle">
                      {visibleCriteria.map((c) => (
                        <label
                          key={c.id}
                          className="flex items-start gap-3 px-3.5 py-2.5 hover:bg-card-hover/60 transition-colors cursor-pointer text-[13px]"
                        >
                          <input
                            type="checkbox"
                            checked={c.completed}
                            onChange={(e) =>
                              studio.curriculum.toggleCurriculumCheck(
                                c.check_key,
                                e.target.checked
                              )
                            }
                            className="mt-1 accent-status-success cursor-pointer shrink-0"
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
              </CollapsibleSection>
            </div>
          )}

          {/* Bottom Unit Stepper Footer */}
          {detail.units.length > 1 && (
            <div className="flex items-center justify-between gap-3 pt-4 border-t border-border-subtle">
              {prevUnit ? (
                <button
                  type="button"
                  className="btn btn-secondary text-left"
                  onClick={() => studio.curriculum.selectCurriculumUnit(prevUnit.id)}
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
                  onClick={() => studio.curriculum.selectCurriculumUnit(nextUnit.id)}
                >
                  Next: {nextUnit.title} →
                </button>
              ) : (
                detail.signoff_checklist.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      studio.layout.activeCurriculumTab = 'signoff';
                      studio.layout.curriculumInspectorOpen = true;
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
