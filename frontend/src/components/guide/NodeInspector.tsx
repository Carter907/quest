import { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import {
  countDraftBodyLines,
  getEligiblePrerequisites,
  getEligibleSubGuides,
  getGuideFrontmatterStatus
} from '../../stores/guideEditorHelpers';
import QuestionBuilder from '../builder/QuestionBuilder';
import PracticeRunner from '../practice/PracticeRunner';

const NodeInspector = observer(function NodeInspector() {
  const guide = studio.selectedGuide;
  const activeGraph = studio.graph;
  const isEditing = studio.editor.isGuideEditing;
  const draft = studio.editor.guideDraft;
  const structuredEditing = Boolean(isEditing && draft && !draft.rawMode);

  // Compact popover states (at most one open at a time for visual calm)
  const [addingTag, setAddingTag] = useState(false);
  const [tagInput, setTagInput] = useState('');

  const [addingPrereq, setAddingPrereq] = useState(false);
  const [prereqQuery, setPrereqQuery] = useState('');

  const [addingSubGuide, setAddingSubGuide] = useState(false);
  const [subGuideQuery, setSubGuideQuery] = useState('');
  const [newSubGuideTarget, setNewSubGuideTarget] = useState('');
  const [newSubGuideAdherence, setNewSubGuideAdherence] = useState('');
  const [newSubGuideSegment, setNewSubGuideSegment] = useState('');
  const [editingSubIdx, setEditingSubIdx] = useState<number | null>(null);

  // Reset inline popovers when switching guides or leaving edit mode
  useEffect(() => {
    setAddingTag(false);
    setTagInput('');
    setAddingPrereq(false);
    setPrereqQuery('');
    setAddingSubGuide(false);
    setSubGuideQuery('');
    setNewSubGuideTarget('');
    setEditingSubIdx(null);
  }, [guide?.id, structuredEditing]);

  const currentScope = structuredEditing && draft ? draft.scope : guide?.scope || '';
  const currentTags = structuredEditing && draft ? draft.tags : guide?.tags || [];
  const currentPrereqs = structuredEditing && draft ? draft.prerequisites : guide?.prerequisites || [];
  const currentSubGuides = structuredEditing && draft ? draft.sub_guides : guide?.sub_guides || [];
  const currentLineCount =
    structuredEditing && draft ? countDraftBodyLines(draft.body) : guide?.line_count || 0;

  const scopes = activeGraph?.scopes || [];
  const adherences = activeGraph?.adherences || [];
  const scopeLevel = scopes.indexOf(currentScope);
  const isNonLeafScope = scopeLevel > 0;

  const eligiblePrereqs = useMemo(() => {
    if (!structuredEditing || !draft) return [];
    const all = getEligiblePrerequisites(activeGraph, draft.guideId, draft.scope, draft.prerequisites);
    const q = prereqQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((g) => g.id.toLowerCase().includes(q));
  }, [structuredEditing, activeGraph, draft?.guideId, draft?.scope, draft?.prerequisites, prereqQuery]);

  const eligibleSubGuides = useMemo(() => {
    if (!structuredEditing || !draft) return [];
    const all = getEligibleSubGuides(activeGraph, draft.guideId, draft.scope);
    const q = subGuideQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((g) => g.id.toLowerCase().includes(q) || g.scope.toLowerCase().includes(q));
  }, [structuredEditing, activeGraph, draft?.guideId, draft?.scope, subGuideQuery]);

  function getSelectedOrDefaultSegment(): string {
    if (studio.startLine !== null) {
      const end = studio.endLine !== null ? studio.endLine : studio.startLine;
      return `${studio.startLine}-${end}`;
    }
    const maxLine = Math.max(1, currentLineCount);
    return `1-${maxLine}`;
  }

  function openAddSubGuidePopover() {
    setAddingTag(false);
    setAddingPrereq(false);
    setEditingSubIdx(null);
    setSubGuideQuery('');
    setNewSubGuideTarget('');
    setNewSubGuideAdherence(adherences[0] || '');
    setNewSubGuideSegment(getSelectedOrDefaultSegment());
    setAddingSubGuide(true);
  }

  function handleConfirmAddSubGuide() {
    if (!newSubGuideTarget.trim()) return;
    studio.editor.addGuideDraftSubGuide({
      guide: newSubGuideTarget.trim(),
      adherence: newSubGuideAdherence || adherences[0] || '',
      segment: newSubGuideSegment.trim() || getSelectedOrDefaultSegment()
    });
    setAddingSubGuide(false);
    setNewSubGuideTarget('');
    setSubGuideQuery('');
  }

  return (
    <section className="bg-surface border-l border-border flex flex-col overflow-hidden h-full">
      <div className="h-10 px-2.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="editorial-tab-group border-b-0 h-full items-end">
          <button
            type="button"
            className={`editorial-tab h-full ${studio.layout.activeRightTab === 'inspector' ? 'is-active' : ''}`}
            onClick={() => {
              studio.layout.activeRightTab = 'inspector';
            }}
          >
            Details
          </button>
          <button
            type="button"
            className={`editorial-tab h-full ${studio.layout.activeRightTab === 'questions' ? 'is-active' : ''}`}
            onClick={() => {
              studio.layout.activeRightTab = 'questions';
            }}
          >
            Author
            <span className="font-mono text-[10px] text-dim">{studio.quizItems.length}</span>
          </button>
          <button
            type="button"
            className={`editorial-tab h-full ${studio.layout.activeRightTab === 'practice' ? 'is-active' : ''}`}
            onClick={() => void studio.practice.openPracticeTab()}
          >
            Practice
            {studio.practice.practiceStage === 'running' && studio.layout.activeRightTab !== 'practice' && (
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
            studio.layout.rightPaneOpen = false;
          }}
          title="Close Right Panel"
        >
          Hide
        </button>
      </div>

      {studio.layout.activeRightTab === 'inspector' ? (
        guide ? (
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
            {/* Summary Card */}
            <div className="bg-card border border-border rounded-[2px] px-3 py-2.5 flex flex-col gap-1 min-w-0">
              <div className="flex justify-between items-center gap-2 min-w-0">
                <h3
                  className="m-0 font-serif text-[15px] font-semibold text-main min-w-0 overflow-hidden text-ellipsis whitespace-nowrap select-text"
                  title={guide.id}
                >
                  {guide.id}
                </h3>
                {structuredEditing ? (
                  <select
                    value={currentScope}
                    onChange={(e) => studio.editor.updateGuideDraftScope(e.target.value)}
                    aria-label="Guide scope"
                    className={`scope-pill cursor-pointer bg-surface focus:outline-none focus:border-accent ${
                      currentScope
                        ? 'active-scope-pill'
                        : 'border-status-warn/60 text-status-warn'
                    }`}
                  >
                    {!currentScope && (
                      <option value="" disabled>
                        Select scope…
                      </option>
                    )}
                    {currentScope && !scopes.includes(currentScope) && (
                      <option value={currentScope}>{currentScope}</option>
                    )}
                    {scopes.map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                ) : guide.parse_error ? (
                  <span
                    className="scope-pill border-status-error/45 bg-status-error/10 text-status-error"
                    title={guide.parse_error}
                  >
                    invalid yaml
                  </span>
                ) : currentScope ? (
                  <span className="scope-pill active-scope-pill" title={currentScope}>
                    {currentScope}
                  </span>
                ) : (
                  <span
                    className="scope-pill border-status-warn/45 bg-status-warn/10 text-status-warn"
                    title="Guide is missing a frontmatter scope"
                  >
                    {getGuideFrontmatterStatus(guide) === 'missing_frontmatter'
                      ? 'no frontmatter'
                      : 'no scope'}
                  </span>
                )}
              </div>
              <div className="text-xs text-dim flex items-center gap-1.5 flex-wrap">
                <span>{currentLineCount} lines</span>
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

            {isEditing && draft?.rawMode && (
              <div className="text-[11.5px] text-dim bg-card border border-border rounded-[5px] px-3 py-2 leading-[1.45]">
                {guide.parse_error ? (
                  <>
                    Fix the YAML frontmatter syntax and press <span className="font-mono text-muted">Ctrl+S</span>{' '}
                    to save and re-enable structured property controls.
                  </>
                ) : (
                  <>
                    Editing raw YAML frontmatter directly. Switch back to Structured Editor via{' '}
                    <span className="font-mono text-muted">⋯</span> to use property controls.
                  </>
                )}
              </div>
            )}

            {/* Quick Switch to Practice or Author (Read mode only to keep Edit mode calm) */}
            {!isEditing && (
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
                      void studio.practice.openPracticeTab('subtree', guide.id, { forceOverview: true })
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
                <button
                  type="button"
                  className="btn btn-secondary w-full mt-0"
                  onClick={() => {
                    studio.layout.activeRightTab = 'questions';
                  }}
                >
                  + Author New Question
                </button>
              </div>
            )}

            {/* Tags (shown in Read mode when non-empty, or always in Structured Edit mode) */}
            {(structuredEditing || currentTags.length > 0) && (
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Tags ({currentTags.length})</span>
                <div className="flex flex-wrap gap-1 items-center">
                  {currentTags.map((tag) => (
                    <span
                      key={tag}
                      className="bg-card border border-border rounded-[4px] px-2 py-0.5 text-[11px] text-muted inline-flex items-center gap-1"
                    >
                      <span>{tag}</span>
                      {structuredEditing && (
                        <button
                          type="button"
                          className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none"
                          onClick={() => studio.editor.removeGuideDraftTag(tag)}
                          title={`Remove tag ${tag}`}
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))}

                  {structuredEditing && !addingTag && (
                    <button
                      type="button"
                      className="bg-transparent border border-dashed border-border rounded-[4px] px-2 py-0.5 text-[11px] text-dim hover:text-main hover:border-border-focus cursor-pointer"
                      onClick={() => {
                        setAddingPrereq(false);
                        setAddingSubGuide(false);
                        setEditingSubIdx(null);
                        setTagInput('');
                        setAddingTag(true);
                      }}
                    >
                      + Tag
                    </button>
                  )}
                </div>

                {structuredEditing && addingTag && (
                  <div className="flex gap-1 mt-0.5">
                    <input
                      type="text"
                      autoFocus
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          if (tagInput.trim()) {
                            studio.editor.addGuideDraftTag(tagInput);
                            setTagInput('');
                            setAddingTag(false);
                          }
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setAddingTag(false);
                        }
                      }}
                      placeholder="Tag name..."
                      className="input-field py-1 text-xs"
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm shrink-0"
                      onClick={() => {
                        if (tagInput.trim()) {
                          studio.editor.addGuideDraftTag(tagInput);
                        }
                        setTagInput('');
                        setAddingTag(false);
                      }}
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Prerequisites */}
            <div className="flex flex-col gap-[5px]">
              <span className="field-label">Prerequisites ({currentPrereqs.length})</span>
              {currentPrereqs.length > 0 || structuredEditing ? (
                <div className="flex flex-wrap gap-1 items-center">
                  {currentPrereqs.map((prereq) =>
                    structuredEditing ? (
                      <span
                        key={prereq}
                        className="bg-card border border-border rounded-[4px] px-2 py-1 text-xs text-main inline-flex items-center gap-1.5"
                      >
                        <span>{prereq}</span>
                        <button
                          type="button"
                          className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none"
                          onClick={() => studio.editor.removeGuideDraftPrerequisite(prereq)}
                          title={`Remove prerequisite ${prereq}`}
                        >
                          ×
                        </button>
                      </span>
                    ) : (
                      <button
                        key={prereq}
                        type="button"
                        className="bg-card border border-border rounded-[4px] px-2 py-1 text-xs text-main cursor-pointer transition-all duration-100 inline-flex items-center gap-1 hover:border-border-focus hover:bg-card-hover"
                        onClick={() => void studio.selectGuide(prereq)}
                      >
                        {prereq}
                      </button>
                    )
                  )}

                  {structuredEditing && (
                    <button
                      type="button"
                      className="bg-transparent border border-dashed border-border rounded-[4px] px-2 py-1 text-[11px] text-dim hover:text-main hover:border-border-focus cursor-pointer"
                      onClick={() => {
                        setAddingTag(false);
                        setAddingSubGuide(false);
                        setEditingSubIdx(null);
                        setPrereqQuery('');
                        setAddingPrereq((v) => !v);
                      }}
                    >
                      + Add
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-xs text-dim italic">Foundational leaf (no prerequisites)</div>
              )}

              {structuredEditing && addingPrereq && (
                <div className="mt-1 bg-card border border-border rounded-[5px] p-2 flex flex-col gap-1.5 shadow-[var(--shadow-float)]">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-semibold uppercase text-dim">
                      Same-scope ({currentScope}) guides
                    </span>
                    <button
                      type="button"
                      className="bg-transparent border-none text-dim hover:text-main text-[11px] p-0"
                      onClick={() => setAddingPrereq(false)}
                    >
                      ✕
                    </button>
                  </div>
                  <input
                    type="text"
                    autoFocus
                    value={prereqQuery}
                    onChange={(e) => setPrereqQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setAddingPrereq(false);
                      }
                    }}
                    placeholder="Filter guides..."
                    className="input-field py-1 text-xs"
                  />
                  <div className="max-h-36 overflow-y-auto flex flex-col gap-0.5">
                    {eligiblePrereqs.length === 0 ? (
                      <div className="text-[11px] text-dim italic px-1 py-1.5">
                        No eligible {currentScope} guides available
                      </div>
                    ) : (
                      eligiblePrereqs.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          className="w-full text-left bg-transparent border-none px-2 py-1 rounded text-xs text-main hover:bg-card-hover flex justify-between items-center"
                          onClick={() => {
                            studio.editor.addGuideDraftPrerequisite(cand.id);
                            setPrereqQuery('');
                            setAddingPrereq(false);
                          }}
                        >
                          <span className="truncate">{cand.id}</span>
                          <span className="text-[10px] text-dim shrink-0">+</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Linked Sub-guides */}
            {(currentSubGuides.length > 0 || (structuredEditing && isNonLeafScope)) && (
              <div className="flex flex-col gap-[5px]">
                <div className="flex justify-between items-center">
                  <span className="field-label">Sub-Guides ({currentSubGuides.length})</span>
                  {structuredEditing && isNonLeafScope && (
                    <button
                      type="button"
                      className="bg-transparent border-none text-[11px] text-dim hover:text-main p-0 cursor-pointer"
                      onClick={() =>
                        addingSubGuide ? setAddingSubGuide(false) : openAddSubGuidePopover()
                      }
                    >
                      {addingSubGuide ? 'Close' : '+ Add'}
                    </button>
                  )}
                </div>

                {currentSubGuides.length === 0 && structuredEditing && (
                  <div className="text-xs text-dim italic">
                    {activeGraph?.require_subguides
                      ? 'At least one sub-guide is required for this scope.'
                      : 'No sub-guides linked.'}
                  </div>
                )}

                {currentSubGuides.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {currentSubGuides.map((sg, idx) =>
                      structuredEditing ? (
                        <div key={`${sg.guide}-${sg.segment}-${idx}`} className="flex flex-col gap-1">
                          <div className="group flex items-center justify-between gap-1.5 bg-card border border-border rounded-[4px] px-2 py-1 text-xs">
                            <button
                              type="button"
                              className="flex-1 min-w-0 bg-transparent border-none p-0 text-left flex items-center justify-between gap-2 text-xs text-main cursor-pointer"
                              onClick={() =>
                                setEditingSubIdx((prev) => (prev === idx ? null : idx))
                              }
                              title="Click to edit adherence and segment"
                            >
                              <span className="truncate font-medium">{sg.guide}</span>
                              <span className="flex items-center gap-1.5 shrink-0 text-[10px] text-dim font-mono">
                                <span>L{sg.segment}</span>
                                <span className="font-sans">{sg.adherence}</span>
                              </span>
                            </button>
                            <button
                              type="button"
                              className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none shrink-0"
                              onClick={() => {
                                studio.editor.removeGuideDraftSubGuide(idx);
                                if (editingSubIdx === idx) setEditingSubIdx(null);
                              }}
                              title={`Remove sub-guide ${sg.guide}`}
                            >
                              ×
                            </button>
                          </div>

                          {editingSubIdx === idx && (
                            <div className="bg-primary/60 border border-border rounded-[4px] p-2 flex flex-col gap-2 text-xs">
                              <div className="grid grid-cols-2 gap-1.5">
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-[10px] text-dim uppercase font-semibold">
                                    Adherence
                                  </span>
                                  <select
                                    value={sg.adherence}
                                    onChange={(e) =>
                                      studio.editor.updateGuideDraftSubGuide(idx, {
                                        ...sg,
                                        adherence: e.target.value
                                      })
                                    }
                                    className="input-field py-1 text-xs"
                                  >
                                    {!adherences.includes(sg.adherence) && sg.adherence && (
                                      <option value={sg.adherence}>{sg.adherence}</option>
                                    )}
                                    {adherences.map((a) => (
                                      <option key={a} value={a}>
                                        {a}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-[10px] text-dim uppercase font-semibold">
                                    Segment
                                  </span>
                                  <input
                                    type="text"
                                    value={sg.segment}
                                    onChange={(e) =>
                                      studio.editor.updateGuideDraftSubGuide(idx, {
                                        ...sg,
                                        segment: e.target.value
                                      })
                                    }
                                    placeholder="1-5"
                                    className="input-field py-1 text-xs font-mono"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-between items-center">
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm h-6 text-[10.5px]"
                                  onClick={() =>
                                    studio.editor.updateGuideDraftSubGuide(idx, {
                                      ...sg,
                                      segment: getSelectedOrDefaultSegment()
                                    })
                                  }
                                  title="Set segment from currently selected editor lines"
                                >
                                  {studio.startLine !== null
                                    ? `Use Lines ${studio.getActiveSegment()}`
                                    : `Use Full (1-${Math.max(1, currentLineCount)})`}
                                </button>
                                <button
                                  type="button"
                                  className="bg-transparent border-none text-[11px] text-dim hover:text-main"
                                  onClick={() => setEditingSubIdx(null)}
                                >
                                  Done
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          key={`${sg.guide}-${sg.segment}-${idx}`}
                          type="button"
                          className="bg-card border border-border rounded-[4px] px-2 py-1 text-xs text-main cursor-pointer transition-all duration-100 inline-flex items-center justify-between gap-2 hover:border-border-focus hover:bg-card-hover text-left"
                          onClick={() => void studio.selectGuide(sg.guide)}
                        >
                          <span className="truncate">{sg.guide}</span>
                          <span className="text-[10px] text-dim font-mono shrink-0">
                            {sg.segment}
                          </span>
                        </button>
                      )
                    )}
                  </div>
                )}

                {structuredEditing && addingSubGuide && (
                  <div className="mt-1 bg-card border border-border rounded-[5px] p-2.5 flex flex-col gap-2 shadow-[var(--shadow-float)]">
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] font-semibold uppercase text-dim">
                        Add Sub-Guide
                      </span>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-main text-[11px] p-0"
                        onClick={() => setAddingSubGuide(false)}
                      >
                        ✕
                      </button>
                    </div>

                    <input
                      type="text"
                      autoFocus
                      value={subGuideQuery}
                      onChange={(e) => setSubGuideQuery(e.target.value)}
                      placeholder="Filter eligible lower-scope guides..."
                      className="input-field py-1 text-xs"
                    />

                    <div className="max-h-28 overflow-y-auto border border-border rounded bg-primary/40 p-0.5 flex flex-col gap-0.5">
                      {eligibleSubGuides.length === 0 ? (
                        <div className="text-[11px] text-dim italic p-1.5">
                          No eligible lower-scope guides found
                        </div>
                      ) : (
                        eligibleSubGuides.map((cand) => {
                          const picked = newSubGuideTarget === cand.id;
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              className={`w-full text-left border-none px-2 py-1 rounded text-xs flex justify-between items-center ${
                                picked
                                  ? 'bg-selection text-accent font-semibold'
                                  : 'bg-transparent text-main hover:bg-card-hover'
                              }`}
                              onClick={() => setNewSubGuideTarget(cand.id)}
                            >
                              <span className="truncate">{cand.id}</span>
                              <span className="text-[10px] text-dim shrink-0 ml-1">
                                {cand.scope}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-dim uppercase font-semibold">
                          Adherence
                        </span>
                        <select
                          value={newSubGuideAdherence}
                          onChange={(e) => setNewSubGuideAdherence(e.target.value)}
                          className="input-field py-1 text-xs"
                        >
                          {adherences.map((a) => (
                            <option key={a} value={a}>
                              {a}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-dim uppercase font-semibold">
                          Segment
                        </span>
                        <input
                          type="text"
                          value={newSubGuideSegment}
                          onChange={(e) => setNewSubGuideSegment(e.target.value)}
                          placeholder="1-5"
                          className="input-field py-1 text-xs font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex justify-between items-center gap-1.5">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm h-6 text-[10.5px]"
                        onClick={() => setNewSubGuideSegment(getSelectedOrDefaultSegment())}
                      >
                        {studio.startLine !== null
                          ? `Use Lines ${studio.getActiveSegment()}`
                          : `Full (1-${Math.max(1, currentLineCount)})`}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm h-6"
                        disabled={!newSubGuideTarget}
                        onClick={handleConfirmAddSubGuide}
                      >
                        Add
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Learning Path Sequence */}
            {!isEditing && studio.learningPath && studio.learningPath.length > 0 && (
              <div className="flex flex-col gap-[5px]">
                <span className="field-label">Prerequisite Dependency Order</span>
                <div className="flex flex-col gap-1 bg-card border border-border rounded px-2.5 py-2">
                  {studio.learningPath.map((step, idx) => (
                    <div
                      key={step}
                      className={`flex items-center gap-1.5 text-xs ${
                        step === guide.id ? 'font-semibold text-accent' : 'text-body'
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
      ) : studio.layout.activeRightTab === 'questions' ? (
        <QuestionBuilder />
      ) : (
        <PracticeRunner />
      )}
    </section>
  );
});

export default NodeInspector;
