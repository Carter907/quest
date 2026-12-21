import { useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import {
  DEFAULT_QUIZ_THRESHOLD,
  generateUniqueId,
  type UnitDraft
} from '../../stores/curriculumEditorHelpers';

function moveItem<T>(arr: T[], idx: number, delta: -1 | 1) {
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  const [item] = arr.splice(idx, 1);
  arr.splice(target, 0, item);
}

const CurriculumUnitEditor = observer(function CurriculumUnitEditor() {
  const draft = studio.curriculum.draft;
  const unit = studio.curriculum.activeDraftUnit;

  const [topicInput, setTopicInput] = useState('');
  const [guideSearch, setGuideSearch] = useState('');
  const [showPlannedGuideForm, setShowPlannedGuideForm] = useState(false);
  const [plannedGuideId, setPlannedGuideId] = useState('');
  const [plannedGuideTitle, setPlannedGuideTitle] = useState('');
  const [plannedGuidePath, setPlannedGuidePath] = useState('');

  const [quizSearch, setQuizSearch] = useState('');
  const [showPlannedQuizForm, setShowPlannedQuizForm] = useState(false);
  const [plannedQuizId, setPlannedQuizId] = useState('');
  const [plannedQuizTitle, setPlannedQuizTitle] = useState('');
  const [plannedQuizPath, setPlannedQuizPath] = useState('');

  const allGuides = studio.graph?.guides || [];
  const allQuizzes = studio.quiz.standaloneQuizzes || [];

  const availableGuideMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of allGuides) m.set(g.id, g.scope || '');
    return m;
  }, [allGuides]);

  const availableQuizMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const q of allQuizzes) m.set(q.id, q.title || q.id);
    return m;
  }, [allQuizzes]);

  if (!draft) return null;

  if (!unit) {
    return (
      <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
        <div className="max-w-sm text-center flex flex-col items-center gap-3">
          <div className="text-sm font-semibold text-main">No Units Yet</div>
          <p className="m-0 text-xs text-dim">
            Add your first unit to organize guides, readings, quizzes, projects, and done criteria.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => studio.curriculum.addUnit()}
          >
            + Add First Unit
          </button>
        </div>
      </div>
    );
  }

  function mutateUnit(fn: (u: UnitDraft) => void) {
    studio.curriculum.updateDraft((d) => {
      const target = d.units.find((x) => x.id === unit!.id);
      if (target) fn(target);
    });
  }

  const linkedGuideIds = new Set(unit.guides.map((g) => g.id));
  const filteredGuides = allGuides
    .filter((g) => !linkedGuideIds.has(g.id))
    .filter((g) => {
      const q = guideSearch.trim().toLowerCase();
      if (!q) return true;
      return g.id.toLowerCase().includes(q) || (g.scope || '').toLowerCase().includes(q);
    })
    .slice(0, 8);

  const linkedQuizIds = new Set(unit.quizzes.map((q) => q.id));
  const filteredQuizzes = allQuizzes
    .filter((q) => !linkedQuizIds.has(q.id))
    .filter((q) => {
      const s = quizSearch.trim().toLowerCase();
      if (!s) return true;
      return q.id.toLowerCase().includes(s) || (q.title || '').toLowerCase().includes(s);
    })
    .slice(0, 8);

  function handleAddTopic() {
    const t = topicInput.trim();
    if (!t) return;
    mutateUnit((u) => {
      if (!u.topics.includes(t)) u.topics.push(t);
    });
    setTopicInput('');
  }

  function handleAddPlannedGuide() {
    const id = plannedGuideId.trim();
    if (!id) return;
    mutateUnit((u) => {
      if (u.guides.some((g) => g.id === id)) return;
      u.guides.push({
        id,
        title: plannedGuideTitle.trim(),
        suggested_path: plannedGuidePath.trim(),
        optional: false
      });
    });
    setPlannedGuideId('');
    setPlannedGuideTitle('');
    setPlannedGuidePath('');
    setShowPlannedGuideForm(false);
  }

  function handleAddPlannedQuiz() {
    const id = plannedQuizId.trim();
    if (!id) return;
    mutateUnit((u) => {
      if (u.quizzes.some((q) => q.id === id)) return;
      u.quizzes.push({
        id,
        title: plannedQuizTitle.trim(),
        suggested_path: plannedQuizPath.trim(),
        mastery_threshold: DEFAULT_QUIZ_THRESHOLD,
        optional: false
      });
    });
    setPlannedQuizId('');
    setPlannedQuizTitle('');
    setPlannedQuizPath('');
    setShowPlannedQuizForm(false);
  }

  return (
    <div className="flex-1 overflow-y-auto px-5 py-5">
      <div className="max-w-4xl mx-auto flex flex-col gap-5">
        {/* Unit Basics */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Unit Details
            </span>
            <span className="text-[10.5px] font-mono text-dim" title="Stable ID used for progress checkmarks">
              id: {unit.id}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-3">
            <div className="flex flex-col gap-1">
              <label className="field-label">Unit Title</label>
              <input
                type="text"
                value={unit.title}
                onChange={(e) => mutateUnit((u) => { u.title = e.target.value; })}
                placeholder="e.g., Virtual Memory & Paging"
                className="input-field text-xs"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="field-label">Time Budget</label>
              <input
                type="text"
                value={unit.time_budget}
                onChange={(e) => mutateUnit((u) => { u.time_budget = e.target.value; })}
                placeholder="e.g., 1 week · 5 hrs"
                className="input-field text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="field-label">Goal (supports Markdown)</label>
            <textarea
              rows={2}
              value={unit.goal}
              onChange={(e) => mutateUnit((u) => { u.goal = e.target.value; })}
              placeholder="What should the learner be able to explain or build by the end of this unit?"
              className="input-field text-xs resize-y"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="field-label">Topics</label>
            <div className="flex flex-wrap gap-1.5">
              {unit.topics.map((t, idx) => (
                <span
                  key={`${t}-${idx}`}
                  className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-card border border-border text-body"
                >
                  <span>{t}</span>
                  <button
                    type="button"
                    className="bg-transparent border-none p-0 text-dim hover:text-status-error cursor-pointer text-[10px]"
                    onClick={() => mutateUnit((u) => { u.topics.splice(idx, 1); })}
                    aria-label={`Remove topic ${t}`}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTopic();
                  }
                }}
                placeholder="Add topic and press Enter..."
                className="input-field text-xs flex-1"
              />
              <button type="button" className="btn btn-secondary text-xs" onClick={handleAddTopic}>
                Add
              </button>
            </div>
          </div>
        </section>

        {/* Guides */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Graph Guides ({unit.guides.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary text-[11px] py-1 px-2"
              onClick={() => setShowPlannedGuideForm((v) => !v)}
            >
              {showPlannedGuideForm ? 'Close Planned Form' : '+ Add Planned Guide'}
            </button>
          </div>

          {/* Search & pick existing workspace guide */}
          <div className="flex flex-col gap-1.5">
            <input
              type="text"
              value={guideSearch}
              onChange={(e) => setGuideSearch(e.target.value)}
              placeholder="Search existing workspace guides to link..."
              className="input-field text-xs"
            />
            {guideSearch.trim() && (
              <div className="bg-card border border-border rounded-[4px] divide-y divide-border-subtle max-h-40 overflow-y-auto">
                {filteredGuides.length === 0 ? (
                  <div className="px-2.5 py-2 text-[11px] text-dim">No matching unlinked guides.</div>
                ) : (
                  filteredGuides.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 bg-transparent border-none text-left text-xs text-main hover:bg-card-hover cursor-pointer"
                      onClick={() => {
                        mutateUnit((u) => {
                          u.guides.push({ id: g.id, title: '', suggested_path: '', optional: false });
                        });
                        setGuideSearch('');
                      }}
                    >
                      <span className="font-mono truncate">{g.id}</span>
                      <span className="text-[10px] uppercase text-dim shrink-0">+ Link ({g.scope})</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {showPlannedGuideForm && (
            <div className="bg-card border border-border rounded-[4px] p-2.5 flex flex-col gap-2">
              <div className="text-[10.5px] font-semibold text-muted">Add Planned Guide (not yet authored)</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={plannedGuideId}
                  onChange={(e) => setPlannedGuideId(e.target.value)}
                  placeholder="Guide ID *"
                  className="input-field font-mono text-xs"
                />
                <input
                  type="text"
                  value={plannedGuideTitle}
                  onChange={(e) => setPlannedGuideTitle(e.target.value)}
                  placeholder="Display title (optional)"
                  className="input-field text-xs"
                />
                <input
                  type="text"
                  value={plannedGuidePath}
                  onChange={(e) => setPlannedGuidePath(e.target.value)}
                  placeholder="Suggested path (e.g. os/vm.md)"
                  className="input-field font-mono text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  className="btn btn-primary text-xs"
                  disabled={!plannedGuideId.trim()}
                  onClick={handleAddPlannedGuide}
                >
                  Add Planned Guide
                </button>
              </div>
            </div>
          )}

          {unit.guides.length === 0 ? (
            <div className="text-xs text-dim italic">No guides linked to this unit yet.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {unit.guides.map((g, idx) => {
                const exists = availableGuideMap.has(g.id);
                return (
                  <div
                    key={`${g.id}-${idx}`}
                    className="flex items-center justify-between gap-2 bg-card border border-border rounded-[4px] px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-main truncate">{g.id}</span>
                      <span
                        className={`text-[9.5px] uppercase font-semibold px-1.5 py-0.5 rounded border ${
                          exists
                            ? 'bg-status-success/10 text-status-success border-status-success/30'
                            : 'bg-status-warn/10 text-status-warn border-status-warn/30'
                        }`}
                      >
                        {exists ? availableGuideMap.get(g.id) || 'linked' : 'planned'}
                      </span>
                      {g.suggested_path && (
                        <span className="text-[10px] font-mono text-dim truncate">{g.suggested_path}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <label className="inline-flex items-center gap-1 text-[10.5px] text-dim cursor-pointer">
                        <input
                          type="checkbox"
                          checked={g.optional}
                          onChange={(e) =>
                            mutateUnit((u) => { u.guides[idx].optional = e.target.checked; })
                          }
                        />
                        Optional
                      </label>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-main cursor-pointer text-xs px-1"
                        disabled={idx === 0}
                        onClick={() => mutateUnit((u) => moveItem(u.guides, idx, -1))}
                        title="Move up"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-main cursor-pointer text-xs px-1"
                        disabled={idx === unit.guides.length - 1}
                        onClick={() => mutateUnit((u) => moveItem(u.guides, idx, 1))}
                        title="Move down"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                        onClick={() => mutateUnit((u) => { u.guides.splice(idx, 1); })}
                        title="Remove"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Readings */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Readings ({unit.readings.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary text-[11px] py-1 px-2"
              onClick={() =>
                mutateUnit((u) => {
                  u.readings.push({
                    id: generateUniqueId('reading', u.readings.map((r) => r.id)),
                    title: '',
                    url: '',
                    source: '',
                    optional: false
                  });
                })
              }
            >
              + Add Reading
            </button>
          </div>
          {unit.readings.length === 0 ? (
            <div className="text-xs text-dim italic">No readings added.</div>
          ) : (
            <div className="flex flex-col gap-2">
              {unit.readings.map((r, idx) => (
                <div key={r.id} className="bg-card border border-border rounded-[4px] p-2.5 flex flex-col gap-2">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-2">
                    <input
                      type="text"
                      value={r.title}
                      onChange={(e) => mutateUnit((u) => { u.readings[idx].title = e.target.value; })}
                      placeholder="Reading title (e.g., OSTEP Ch 18: Paging)"
                      className="input-field text-xs"
                    />
                    <input
                      type="text"
                      value={r.source}
                      onChange={(e) => mutateUnit((u) => { u.readings[idx].source = e.target.value; })}
                      placeholder="Source (e.g., OSTEP)"
                      className="input-field text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={r.url}
                      onChange={(e) => mutateUnit((u) => { u.readings[idx].url = e.target.value; })}
                      placeholder="https://... (optional)"
                      className="input-field font-mono text-xs flex-1"
                    />
                    <label className="inline-flex items-center gap-1 text-[10.5px] text-dim cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={r.optional}
                        onChange={(e) =>
                          mutateUnit((u) => { u.readings[idx].optional = e.target.checked; })
                        }
                      />
                      Optional
                    </label>
                    <button
                      type="button"
                      className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                      onClick={() => mutateUnit((u) => { u.readings.splice(idx, 1); })}
                      title="Remove reading"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quizzes */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Standalone Quizzes ({unit.quizzes.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary text-[11px] py-1 px-2"
              onClick={() => setShowPlannedQuizForm((v) => !v)}
            >
              {showPlannedQuizForm ? 'Close Planned Form' : '+ Add Planned Quiz'}
            </button>
          </div>

          <div className="flex flex-col gap-1.5">
            <input
              type="text"
              value={quizSearch}
              onChange={(e) => setQuizSearch(e.target.value)}
              placeholder="Search existing standalone quizzes to link..."
              className="input-field text-xs"
            />
            {quizSearch.trim() && (
              <div className="bg-card border border-border rounded-[4px] divide-y divide-border-subtle max-h-40 overflow-y-auto">
                {filteredQuizzes.length === 0 ? (
                  <div className="px-2.5 py-2 text-[11px] text-dim">No matching unlinked quizzes.</div>
                ) : (
                  filteredQuizzes.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 bg-transparent border-none text-left text-xs text-main hover:bg-card-hover cursor-pointer"
                      onClick={() => {
                        mutateUnit((u) => {
                          u.quizzes.push({
                            id: q.id,
                            title: '',
                            suggested_path: '',
                            mastery_threshold: DEFAULT_QUIZ_THRESHOLD,
                            optional: false
                          });
                        });
                        setQuizSearch('');
                      }}
                    >
                      <span className="truncate">{q.title || q.id}</span>
                      <span className="text-[10px] font-mono text-dim shrink-0">+ Link</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {showPlannedQuizForm && (
            <div className="bg-card border border-border rounded-[4px] p-2.5 flex flex-col gap-2">
              <div className="text-[10.5px] font-semibold text-muted">Add Planned Quiz</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={plannedQuizId}
                  onChange={(e) => setPlannedQuizId(e.target.value)}
                  placeholder="Quiz ID *"
                  className="input-field font-mono text-xs"
                />
                <input
                  type="text"
                  value={plannedQuizTitle}
                  onChange={(e) => setPlannedQuizTitle(e.target.value)}
                  placeholder="Title (optional)"
                  className="input-field text-xs"
                />
                <input
                  type="text"
                  value={plannedQuizPath}
                  onChange={(e) => setPlannedQuizPath(e.target.value)}
                  placeholder="Suggested path"
                  className="input-field font-mono text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  className="btn btn-primary text-xs"
                  disabled={!plannedQuizId.trim()}
                  onClick={handleAddPlannedQuiz}
                >
                  Add Planned Quiz
                </button>
              </div>
            </div>
          )}

          {unit.quizzes.length === 0 ? (
            <div className="text-xs text-dim italic">No quizzes linked to this unit.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {unit.quizzes.map((q, idx) => {
                const exists = availableQuizMap.has(q.id);
                return (
                  <div
                    key={`${q.id}-${idx}`}
                    className="flex items-center justify-between gap-2 bg-card border border-border rounded-[4px] px-2.5 py-1.5 flex-wrap"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-main truncate">
                        {exists ? availableQuizMap.get(q.id) : q.id}
                      </span>
                      <span
                        className={`text-[9.5px] uppercase font-semibold px-1.5 py-0.5 rounded border ${
                          exists
                            ? 'bg-status-success/10 text-status-success border-status-success/30'
                            : 'bg-status-warn/10 text-status-warn border-status-warn/30'
                        }`}
                      >
                        {exists ? 'linked' : 'planned'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1 text-[10.5px] text-dim">
                        <span>Pass %</span>
                        <input
                          type="number"
                          min={10}
                          max={100}
                          step={5}
                          value={Math.round((q.mastery_threshold || DEFAULT_QUIZ_THRESHOLD) * 100)}
                          onChange={(e) => {
                            const pct = Math.min(100, Math.max(1, Number(e.target.value) || 80));
                            mutateUnit((u) => { u.quizzes[idx].mastery_threshold = pct / 100; });
                          }}
                          className="input-field w-14 py-0.5 px-1.5 text-[11px] font-mono text-center"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-[10.5px] text-dim cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.optional}
                          onChange={(e) =>
                            mutateUnit((u) => { u.quizzes[idx].optional = e.target.checked; })
                          }
                        />
                        Optional
                      </label>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                        onClick={() => mutateUnit((u) => { u.quizzes.splice(idx, 1); })}
                        title="Remove quiz"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Projects */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Projects &amp; Labs ({unit.projects.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary text-[11px] py-1 px-2"
              onClick={() =>
                mutateUnit((u) => {
                  u.projects.push({
                    id: generateUniqueId('project', u.projects.map((p) => p.id)),
                    title: '',
                    summary: '',
                    path: '',
                    commands: [],
                    optional: false
                  });
                })
              }
            >
              + Add Project
            </button>
          </div>
          {unit.projects.length === 0 ? (
            <div className="text-xs text-dim italic">No projects added.</div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {unit.projects.map((p, idx) => (
                <div key={p.id} className="bg-card border border-border rounded-[4px] p-3 flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={p.title}
                      onChange={(e) => mutateUnit((u) => { u.projects[idx].title = e.target.value; })}
                      placeholder="Project title"
                      className="input-field text-xs flex-1"
                    />
                    <input
                      type="text"
                      value={p.path}
                      onChange={(e) => mutateUnit((u) => { u.projects[idx].path = e.target.value; })}
                      placeholder="Workspace path (optional)"
                      className="input-field font-mono text-xs w-44"
                    />
                    <label className="inline-flex items-center gap-1 text-[10.5px] text-dim cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={p.optional}
                        onChange={(e) =>
                          mutateUnit((u) => { u.projects[idx].optional = e.target.checked; })
                        }
                      />
                      Optional
                    </label>
                    <button
                      type="button"
                      className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                      onClick={() => mutateUnit((u) => { u.projects.splice(idx, 1); })}
                      title="Remove project"
                    >
                      ✕
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={p.summary}
                    onChange={(e) => mutateUnit((u) => { u.projects[idx].summary = e.target.value; })}
                    placeholder="Summary / acceptance criteria..."
                    className="input-field text-xs resize-y"
                  />
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-semibold text-dim">Commands</span>
                      <button
                        type="button"
                        className="bg-transparent border-none text-[10.5px] text-accent hover:underline cursor-pointer"
                        onClick={() =>
                          mutateUnit((u) => { u.projects[idx].commands.push({ key: '', value: '' }); })
                        }
                      >
                        + Add Command
                      </button>
                    </div>
                    {p.commands.map((cmd, ci) => (
                      <div key={ci} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={cmd.key}
                          onChange={(e) =>
                            mutateUnit((u) => { u.projects[idx].commands[ci].key = e.target.value; })
                          }
                          placeholder="label (e.g. test)"
                          className="input-field font-mono text-[11px] w-28"
                        />
                        <input
                          type="text"
                          value={cmd.value}
                          onChange={(e) =>
                            mutateUnit((u) => { u.projects[idx].commands[ci].value = e.target.value; })
                          }
                          placeholder="command (e.g. go test ./...)"
                          className="input-field font-mono text-[11px] flex-1"
                        />
                        <button
                          type="button"
                          className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                          onClick={() =>
                            mutateUnit((u) => { u.projects[idx].commands.splice(ci, 1); })
                          }
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Materials */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Study Materials ({unit.materials.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary text-[11px] py-1 px-2"
              onClick={() =>
                mutateUnit((u) => { u.materials.push({ title: '', path: '' }); })
              }
            >
              + Add Material
            </button>
          </div>
          {unit.materials.length === 0 ? (
            <div className="text-xs text-dim italic">No local .materials/ or .references/ files linked.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {unit.materials.map((m, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={m.title}
                    onChange={(e) => mutateUnit((u) => { u.materials[idx].title = e.target.value; })}
                    placeholder="Display title"
                    className="input-field text-xs w-48"
                  />
                  <input
                    type="text"
                    value={m.path}
                    onChange={(e) => mutateUnit((u) => { u.materials[idx].path = e.target.value; })}
                    placeholder=".materials/cheatsheet.pdf"
                    className="input-field font-mono text-xs flex-1"
                  />
                  <button
                    type="button"
                    className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                    onClick={() => mutateUnit((u) => { u.materials.splice(idx, 1); })}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Done Criteria */}
        <section className="bg-surface border border-border rounded-[6px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.5px] text-dim">
              Done Criteria ({unit.done_criteria.length})
            </span>
            <button
              type="button"
              className="btn btn-secondary text-[11px] py-1 px-2"
              onClick={() =>
                mutateUnit((u) => {
                  u.done_criteria.push({
                    id: generateUniqueId('criterion', u.done_criteria.map((c) => c.id)),
                    text: ''
                  });
                })
              }
            >
              + Add Criterion
            </button>
          </div>
          {unit.done_criteria.length === 0 ? (
            <div className="text-xs text-dim italic">No completion criteria added.</div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {unit.done_criteria.map((c, idx) => (
                <div key={c.id} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={c.text}
                    onChange={(e) => mutateUnit((u) => { u.done_criteria[idx].text = e.target.value; })}
                    placeholder="I can explain / implement..."
                    className="input-field text-xs flex-1"
                  />
                  <button
                    type="button"
                    className="bg-transparent border-none text-dim hover:text-main cursor-pointer text-xs px-1"
                    disabled={idx === 0}
                    onClick={() => mutateUnit((u) => moveItem(u.done_criteria, idx, -1))}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="bg-transparent border-none text-dim hover:text-main cursor-pointer text-xs px-1"
                    disabled={idx === unit.done_criteria.length - 1}
                    onClick={() => mutateUnit((u) => moveItem(u.done_criteria, idx, 1))}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="bg-transparent border-none text-dim hover:text-status-error cursor-pointer text-xs px-1"
                    onClick={() => mutateUnit((u) => { u.done_criteria.splice(idx, 1); })}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
});

export default CurriculumUnitEditor;
