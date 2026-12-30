import { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import SourcesEditor from './SourcesEditor';
import SubjectsEditor from './SubjectsEditor';
import {
  filledSources,
  manifestDraftEquals,
  manifestDraftFromGraph,
  moveArrayItem,
  type ManifestDraft
} from '../../stores/graphHelpers';
import type { graph } from '../../models';

const WorkspaceSettingsModal = observer(function WorkspaceSettingsModal() {
  const studio = useStudio();
  const isOpen = studio.showSettingsModal;
  const activeGraph = studio.graph;

  const [tab, setTab] = useState<'manifest' | 'tours'>('manifest');
  const [initialDraft, setInitialDraft] = useState<ManifestDraft | null>(null);
  const [draft, setDraft] = useState<ManifestDraft | null>(null);
  // The version of the manifest that the draft started from
  const [baseRevision, setBaseRevision] = useState('');

  // Manifest inline inputs
  const [newScope, setNewScope] = useState('');

  // Tours UI state
  const [selectedTourIdx, setSelectedTourIdx] = useState<number>(0);
  const [tourGuideQuery, setTourGuideQuery] = useState('');

  // Save state
  const [saving, setSaving] = useState(false);
  const [blockingIssues, setBlockingIssues] = useState<graph.ValidationIssueDTO[]>([]);
  const [errorMessage, setErrorMessage] = useState('');

  const isDirty = Boolean(draft && initialDraft && !manifestDraftEquals(draft, initialDraft));
  const manifestRevision = activeGraph?.manifest_revision;
  const hasConflict = isDirty && !saving && manifestRevision !== baseRevision;

  function loadDraft() {
    if (!activeGraph) return;
    setInitialDraft(manifestDraftFromGraph(activeGraph));
    setDraft(manifestDraftFromGraph(activeGraph));
    setBaseRevision(activeGraph.manifest_revision);
    setNewScope('');
    setSelectedTourIdx(0);
    setTourGuideQuery('');
    setBlockingIssues([]);
    setErrorMessage('');
  }

  useEffect(() => {
    if (!isOpen) return;
    loadDraft();
    setTab(studio.settingsInitialTab);
    setSaving(false);
  }, [isOpen]);

  // Follow outside changes, unless that would lose edits.
  useEffect(() => {
    if (isOpen && !isDirty && manifestRevision !== baseRevision) loadDraft();
  }, [isOpen, isDirty, manifestRevision, baseRevision]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        e.preventDefault();
        studio.closeSettingsModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, saving]);

  const allGuideSummaries = activeGraph?.guides || [];
  const selectedTour =
    draft && draft.tours.length > 0
      ? draft.tours[Math.min(selectedTourIdx, draft.tours.length - 1)]
      : null;

  const availableTourGuides = useMemo(() => {
    if (!selectedTour) return [];
    const q = tourGuideQuery.trim().toLowerCase();
    return allGuideSummaries.filter((g) => {
      if (!q) return true;
      return g.id.toLowerCase().includes(q) || g.scope.toLowerCase().includes(q);
    });
  }, [allGuideSummaries, selectedTour, tourGuideQuery]);

  if (!isOpen || !activeGraph || !draft || !initialDraft) return null;

  const safeTourIdx =
    draft.tours.length > 0 ? Math.min(selectedTourIdx, draft.tours.length - 1) : -1;

  function clearErrors() {
    if (blockingIssues.length > 0) setBlockingIssues([]);
    if (errorMessage) setErrorMessage('');
  }

  function handleAddScope() {
    const trimmed = newScope.trim();
    if (!trimmed || draft!.scopes.includes(trimmed)) return;
    setDraft((prev) => (prev ? { ...prev, scopes: [...prev.scopes, trimmed] } : prev));
    setNewScope('');
    clearErrors();
  }

  function handleAddTour() {
    setDraft((prev) => {
      if (!prev) return prev;
      const base = 'New Tour';
      let name = base;
      let n = 2;
      while (prev.tours.some((t) => t.name === name)) {
        name = `${base} ${n++}`;
      }
      const nextTours = [...prev.tours, { name, guides: [] }];
      setSelectedTourIdx(nextTours.length - 1);
      return { ...prev, tours: nextTours };
    });
    clearErrors();
  }

  function handleDeleteTour(idx: number) {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextTours = prev.tours.filter((_, i) => i !== idx);
      setSelectedTourIdx(Math.max(0, Math.min(idx, nextTours.length - 1)));
      return { ...prev, tours: nextTours };
    });
    clearErrors();
  }

  function updateTour(idx: number, updater: (tour: { name: string; guides: string[] }) => { name: string; guides: string[] }) {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextTours = prev.tours.map((t, i) => (i === idx ? updater(t) : t));
      return { ...prev, tours: nextTours };
    });
    clearErrors();
  }

  /** Keeps local edits after an outside change, so the next save replaces that change. */
  function keepLocalEdits() {
    setInitialDraft(manifestDraftFromGraph(activeGraph!));
    setBaseRevision(activeGraph!.manifest_revision);
    clearErrors();
  }

  async function handleSave() {
    if (!draft) return;
    setSaving(true);
    setBlockingIssues([]);
    setErrorMessage('');
    try {
      const input = {
        title: draft.title.trim(),
        description: draft.description.trim(),
        subjects: draft.subjects.map((name) => name.trim()).filter(Boolean),
        authors: draft.authors.map((name) => name.trim()).filter(Boolean),
        license: draft.license.trim(),
        sources: filledSources(draft.sources),
        scopes: draft.scopes,
        relaxed_subguides: draft.relaxed_subguides,
        strict_coverage: draft.strict_coverage,
        require_subguides: draft.require_subguides,
        tours: draft.tours
      };
      const res = await studio.updateManifest(input, baseRevision);

      if (res.saved) {
        studio.closeSettingsModal();
      } else {
        const errs = (res.validation?.issues || []).filter((iss) => iss.severity === 'error');
        setBlockingIssues(errs);
        if (errs.length === 0) {
          setErrorMessage('Manifest update was blocked by validation.');
        }
      }
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to update manifest'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-scrim-strong backdrop-blur-[2px] z-[9990] flex justify-center items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          studio.closeSettingsModal();
        }
      }}
    >
      <div className="w-[620px] max-w-full h-[560px] max-h-[88vh] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-2.5 border-b border-border bg-card flex justify-between items-center gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 id="workspace-settings-title" className="m-0 font-serif text-[15px] font-semibold text-main shrink-0">
              Graph Settings
            </h2>
            <div className="editorial-tab-group border-b-0" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'manifest'}
                className={`editorial-tab editorial-tab-sm ${tab === 'manifest' ? 'is-active' : ''}`}
                onClick={() => setTab('manifest')}
              >
                Manifest
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'tours'}
                className={`editorial-tab editorial-tab-sm ${tab === 'tours' ? 'is-active' : ''}`}
                onClick={() => setTab('tours')}
              >
                <span>Tours</span>
                <span className="text-[10px] font-mono text-dim">{draft.tours.length}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-mono text-dim bg-surface border border-border rounded-[2px] px-1.5 py-0.5">
              {activeGraph.manifest_file || 'manifest.yaml'}
            </span>
            <button
              type="button"
              className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded-none hover:text-main hover:bg-tint"
              onClick={() => studio.closeSettingsModal()}
              disabled={saving}
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Tab Content */}
        {tab === 'manifest' ? (
          <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="settings-title" className="field-label">
                  Title
                </label>
                <input
                  id="settings-title"
                  type="text"
                  value={draft.title}
                  onChange={(e) => {
                    setDraft((prev) => (prev ? { ...prev, title: e.target.value } : prev));
                    clearErrors();
                  }}
                  className="input-field"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="settings-desc" className="field-label">
                  Description
                </label>
                <textarea
                  id="settings-desc"
                  rows={2}
                  value={draft.description}
                  onChange={(e) => {
                    setDraft((prev) => (prev ? { ...prev, description: e.target.value } : prev));
                    clearErrors();
                  }}
                  placeholder="Optional graph description..."
                  className="input-field textarea text-xs"
                />
              </div>

              <SubjectsEditor
                subjects={draft.subjects}
                onChange={(subjects) => {
                  setDraft((prev) => (prev ? { ...prev, subjects } : prev));
                  clearErrors();
                }}
              />

              <div className="flex flex-col gap-1">
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="settings-authors" className="field-label">
                      Authors
                    </label>
                    <textarea
                      id="settings-authors"
                      rows={2}
                      value={draft.authors.join('\n')}
                      onChange={(e) => {
                        const authors = e.target.value ? e.target.value.split('\n') : [];
                        setDraft((prev) => (prev ? { ...prev, authors } : prev));
                        clearErrors();
                      }}
                      placeholder="Optional, one name per line"
                      aria-describedby="settings-credits-hint"
                      className="input-field textarea text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="settings-license" className="field-label">
                      License
                    </label>
                    <input
                      id="settings-license"
                      type="text"
                      value={draft.license}
                      onChange={(e) => {
                        setDraft((prev) => (prev ? { ...prev, license: e.target.value } : prev));
                        clearErrors();
                      }}
                      placeholder="Optional, such as CC-BY-4.0"
                      aria-describedby="settings-credits-hint"
                      className="input-field text-xs"
                    />
                  </div>
                </div>
                <span id="settings-credits-hint" className="text-[11px] text-dim">
                  Shown to anyone you share the graph with. Older versions of Quest and qst can't open
                  graphs that use these fields.
                </span>
              </div>
            </div>

            <SourcesEditor
              sources={draft.sources}
              onChange={(sources) => {
                setDraft((prev) => (prev ? { ...prev, sources } : prev));
                clearErrors();
              }}
            />

            {/* Scope Ladder */}
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center">
                <span className="field-label">Scope Ladder (Leaf → Highest)</span>
                <span className="text-[10px] text-dim">
                  Level 0 is the foundational leaf scope
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {draft.scopes.map((sc, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 bg-card border border-border rounded px-2 py-1"
                  >
                    <span className="text-[10px] font-mono text-dim w-4 text-right shrink-0">
                      {idx}
                    </span>
                    <input
                      type="text"
                      value={sc}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                scopes: prev.scopes.map((item, i) => (i === idx ? val : item))
                              }
                            : prev
                        );
                        clearErrors();
                      }}
                      className="flex-1 bg-transparent border-none text-xs text-main outline-none min-w-0"
                    />
                    {idx === 0 && (
                      <span className="text-[9px] uppercase text-dim bg-surface border border-border px-1 rounded shrink-0">
                        leaf
                      </span>
                    )}
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25"
                        disabled={idx === 0}
                        onClick={() => {
                          setDraft((prev) =>
                            prev
                              ? { ...prev, scopes: moveArrayItem(prev.scopes, idx, idx - 1) }
                              : prev
                          );
                          clearErrors();
                        }}
                        title="Move lower in hierarchy"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25"
                        disabled={idx === draft.scopes.length - 1}
                        onClick={() => {
                          setDraft((prev) =>
                            prev
                              ? { ...prev, scopes: moveArrayItem(prev.scopes, idx, idx + 1) }
                              : prev
                          );
                          clearErrors();
                        }}
                        title="Move higher in hierarchy"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="bg-transparent border-none text-dim hover:text-danger px-1 text-[11px] disabled:opacity-25"
                        disabled={draft.scopes.length <= 1}
                        onClick={() => {
                          setDraft((prev) =>
                            prev
                              ? { ...prev, scopes: prev.scopes.filter((_, i) => i !== idx) }
                              : prev
                          );
                          clearErrors();
                        }}
                        title="Remove scope"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-1.5 mt-0.5">
                <input
                  type="text"
                  value={newScope}
                  onChange={(e) => setNewScope(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddScope();
                    }
                  }}
                  placeholder="Add new scope..."
                  className="input-field py-1 text-xs"
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm shrink-0"
                  onClick={handleAddScope}
                >
                  Add
                </button>
              </div>
            </div>

            {/* Strictness Rules */}
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <span className="field-label">Validation Strictness</span>
              <label className="flex items-start gap-2 text-xs text-body cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={draft.require_subguides}
                  onChange={(e) => {
                    setDraft((prev) =>
                      prev ? { ...prev, require_subguides: e.target.checked } : prev
                    );
                    clearErrors();
                  }}
                />
                <span>
                  <strong className="font-medium text-main">Require sub-guides</strong>
                  <span className="block text-[11px] text-dim">
                    Non-leaf scopes must link to at least one sub-guide.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 text-xs text-body cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={draft.relaxed_subguides}
                  onChange={(e) => {
                    setDraft((prev) =>
                      prev ? { ...prev, relaxed_subguides: e.target.checked } : prev
                    );
                    clearErrors();
                  }}
                />
                <span>
                  <strong className="font-medium text-main">Relaxed sub-guides</strong>
                  <span className="block text-[11px] text-dim">
                    Allow linking to any lower scope instead of strict N−1 step-down.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 text-xs text-body cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={draft.strict_coverage}
                  onChange={(e) => {
                    setDraft((prev) =>
                      prev ? { ...prev, strict_coverage: e.target.checked } : prev
                    );
                    clearErrors();
                  }}
                />
                <span>
                  <strong className="font-medium text-main">Strict coverage</strong>
                  <span className="block text-[11px] text-dim">
                    Every body line in non-leaf guides must be covered by a sub-guide segment.
                  </span>
                </span>
              </label>
            </div>
          </div>
        ) : (
          /* Tours Tab */
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Tour List */}
            <div className="w-48 border-r border-border bg-primary/40 flex flex-col shrink-0">
              <div className="p-2 border-b border-border flex justify-between items-center">
                <span className="field-label">Tours</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm h-6 px-2 text-[11px]"
                  onClick={handleAddTour}
                >
                  + New
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-1 flex flex-col gap-0.5">
                {draft.tours.length === 0 ? (
                  <div className="p-3 text-[11px] text-dim text-center">No tours yet</div>
                ) : (
                  draft.tours.map((t, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`w-full flex justify-between items-center gap-1.5 px-2 py-1.5 rounded text-left text-xs border transition-colors ${
                        idx === safeTourIdx
                          ? 'bg-selection border-accent/35 text-main font-semibold'
                          : 'bg-transparent border-transparent text-muted hover:bg-card-hover hover:text-main'
                      }`}
                      onClick={() => setSelectedTourIdx(idx)}
                    >
                      <span className="truncate">{t.name || '(Untitled)'}</span>
                      <span className="text-[10px] font-mono text-dim shrink-0">
                        {t.guides.length}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Selected Tour Editor */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 min-w-0">
              {selectedTour && safeTourIdx >= 0 ? (
                <>
                  <div className="flex items-end gap-2">
                    <div className="flex-1 flex flex-col gap-1 min-w-0">
                      <label htmlFor="tour-name-input" className="field-label">
                        Tour Name
                      </label>
                      <input
                        id="tour-name-input"
                        type="text"
                        value={selectedTour.name}
                        onChange={(e) =>
                          updateTour(safeTourIdx, (t) => ({ ...t, name: e.target.value }))
                        }
                        placeholder="e.g., Quick Tour"
                        className="input-field"
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary text-danger hover:border-danger/50 shrink-0"
                      onClick={() => handleDeleteTour(safeTourIdx)}
                    >
                      Delete
                    </button>
                  </div>

                  {/* Ordered Guides in Tour */}
                  <div className="flex flex-col gap-1.5">
                    <span className="field-label">
                      Tour Sequence ({selectedTour.guides.length})
                    </span>
                    {selectedTour.guides.length === 0 ? (
                      <div className="text-xs text-dim italic bg-card border border-border rounded px-3 py-2">
                        Add guides below to build this tour sequence.
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {selectedTour.guides.map((gid, gIdx) => (
                          <div
                            key={`${gid}-${gIdx}`}
                            className="flex items-center justify-between gap-2 bg-card border border-border rounded px-2.5 py-1 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[10px] font-mono text-dim w-4">
                                {gIdx + 1}.
                              </span>
                              <span className="text-main truncate">{gid}</span>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                className="bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25"
                                disabled={gIdx === 0}
                                onClick={() =>
                                  updateTour(safeTourIdx, (t) => ({
                                    ...t,
                                    guides: moveArrayItem(t.guides, gIdx, gIdx - 1)
                                  }))
                                }
                                title="Move up"
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className="bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25"
                                disabled={gIdx === selectedTour.guides.length - 1}
                                onClick={() =>
                                  updateTour(safeTourIdx, (t) => ({
                                    ...t,
                                    guides: moveArrayItem(t.guides, gIdx, gIdx + 1)
                                  }))
                                }
                                title="Move down"
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className="bg-transparent border-none text-dim hover:text-danger px-1 text-[11px]"
                                onClick={() =>
                                  updateTour(safeTourIdx, (t) => ({
                                    ...t,
                                    guides: t.guides.filter((_, i) => i !== gIdx)
                                  }))
                                }
                                title="Remove from tour"
                              >
                                ×
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Add Guide Picker */}
                  <div className="flex flex-col gap-1.5 border-t border-border pt-3">
                    <span className="field-label">Add Guide to Tour</span>
                    <input
                      type="text"
                      value={tourGuideQuery}
                      onChange={(e) => setTourGuideQuery(e.target.value)}
                      placeholder="Filter workspace guides..."
                      className="input-field py-1 text-xs"
                    />
                    <div className="max-h-36 overflow-y-auto border border-border rounded bg-primary/40 p-1 flex flex-col gap-0.5">
                      {availableTourGuides.length === 0 ? (
                        <div className="p-2 text-[11px] text-dim text-center">
                          No matching guides
                        </div>
                      ) : (
                        availableTourGuides.map((g) => {
                          const alreadyAdded = selectedTour.guides.includes(g.id);
                          return (
                            <button
                              key={g.id}
                              type="button"
                              className="w-full flex justify-between items-center px-2 py-1 rounded text-left text-xs bg-transparent border-none hover:bg-card-hover text-main"
                              onClick={() =>
                                updateTour(safeTourIdx, (t) => ({
                                  ...t,
                                  guides: [...t.guides, g.id]
                                }))
                              }
                            >
                              <span className="truncate">{g.id}</span>
                              <span className="text-[10px] text-dim shrink-0 ml-2">
                                {alreadyAdded ? 'in tour • + add again' : `+ ${g.scope}`}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-2.5 text-center p-4">
                  <p className="m-0 text-xs text-dim">
                    Tours define curated learning sequences across your knowledge graph.
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleAddTour}
                  >
                    + Create First Tour
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {hasConflict && (
          <div className="px-4 py-2 bg-status-warn/10 border-t border-status-warn/30 flex flex-wrap justify-between items-center gap-2 text-xs shrink-0">
            <span className="text-status-warn font-medium">
              These settings were modified externally on disk. Your edits won’t be saved until you
              choose a version.
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="btn btn-secondary btn-sm h-6 text-[11px]"
                onClick={loadDraft}
              >
                Reload from Disk
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm h-6 text-[11px]"
                onClick={keepLocalEdits}
              >
                Keep Local Edits
              </button>
            </div>
          </div>
        )}

        {/* Inline Blocking Error Strip */}
        {!hasConflict && (blockingIssues.length > 0 || errorMessage) && (
          <div className="px-4 py-2.5 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error max-h-32 overflow-y-auto shrink-0">
            <div className="flex justify-between items-center mb-1">
              <span className="font-semibold">
                Save blocked by {blockingIssues.length || 1} validation error
                {blockingIssues.length === 1 || (!blockingIssues.length && errorMessage) ? '' : 's'}
              </span>
              <button
                type="button"
                className="bg-transparent border-none text-status-error/80 hover:text-status-error text-[11px] p-0"
                onClick={clearErrors}
              >
                Dismiss
              </button>
            </div>
            {errorMessage && <div>{errorMessage}</div>}
            {blockingIssues.length > 0 && (
              <ul className="m-0 pl-4 flex flex-col gap-0.5">
                {blockingIssues.map((iss, idx) => (
                  <li key={`${iss.code}-${idx}`}>
                    {iss.guide_id && (
                      <span className="font-mono font-semibold mr-1">[{iss.guide_id}]</span>
                    )}
                    <span>{iss.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border bg-card flex justify-between items-center gap-2 shrink-0">
          <span className="text-[11px] text-dim">
            {isDirty ? 'Unsaved manifest changes' : 'Up to date'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => studio.closeSettingsModal()}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleSave()}
              disabled={saving || !isDirty || hasConflict}
            >
              {saving ? 'Validating & Saving…' : 'Save Changes'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default WorkspaceSettingsModal;
