import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import {
  getEligiblePrerequisites,
  getEligibleSubGuides,
  type EditableSubGuide
} from '../../stores/guideEditorHelpers';
import { formatGuideTitleFromId } from '@qst/ui/stores/guideTree';
import type { graph } from '../../../wailsjs/go/models';
import { segmentLabel } from '@qst/ui/stores/segments';

const NEW_FOLDER_SENTINEL = '__NEW_FOLDER__';

const NewGuideModal = observer(function NewGuideModal() {
  const isOpen = studio.showNewGuideModal;
  const activeGraph = studio.graph;

  const [guideId, setGuideId] = useState('');
  const [scope, setScope] = useState('');
  const [folderMode, setFolderMode] = useState('');
  const [customFolder, setCustomFolder] = useState('');

  // Sub-guides (auto-shown when require_subguides && non-leaf scope)
  const [subGuides, setSubGuides] = useState<EditableSubGuide[]>([]);
  const [subTarget, setSubTarget] = useState('');
  const [subAdherence, setSubAdherence] = useState('');

  // Optional progressive-disclosure fields
  const [showOptional, setShowOptional] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [prerequisites, setPrerequisites] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [blockingIssues, setBlockingIssues] = useState<graph.ValidationIssueDTO[]>([]);
  const [errorMessage, setErrorMessage] = useState('');

  const idInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen || !activeGraph) return;
    setGuideId(studio.newGuideDefaultId || '');
    setScope(activeGraph.scopes?.[0] || '');
    const defFolder = studio.newGuideDefaultFolder || '';
    if (defFolder && !studio.guideFolders.includes(defFolder)) {
      setFolderMode(NEW_FOLDER_SENTINEL);
      setCustomFolder(defFolder);
    } else {
      setFolderMode(defFolder);
      setCustomFolder('');
    }
    setSubGuides([]);
    setSubTarget('');
    setSubAdherence(activeGraph.adherences?.[0] || '');
    setShowOptional(false);
    setTags([]);
    setTagInput('');
    setPrerequisites([]);
    setSubmitting(false);
    setBlockingIssues([]);
    setErrorMessage('');

    const timer = setTimeout(() => {
      idInputRef.current?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [isOpen, activeGraph]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        studio.closeNewGuideModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting]);

  const scopes = activeGraph?.scopes || [];
  const adherences = activeGraph?.adherences || [];
  const scopeLevel = scopes.indexOf(scope);
  const isNonLeaf = scopeLevel > 0;
  const requiresSubGuides = Boolean(activeGraph?.require_subguides && isNonLeaf);

  const eligibleSubGuides = useMemo(
    () => getEligibleSubGuides(activeGraph, guideId.trim(), scope),
    [activeGraph, guideId, scope]
  );

  const eligiblePrereqs = useMemo(
    () => getEligiblePrerequisites(activeGraph, guideId.trim(), scope, prerequisites),
    [activeGraph, guideId, scope, prerequisites]
  );

  const duplicateGuide = useMemo(() => {
    const trimmed = guideId.trim().toLowerCase();
    if (!trimmed || !activeGraph) return null;
    return activeGraph.guides.find((g) => g.id.toLowerCase() === trimmed) || null;
  }, [guideId, activeGraph]);

  if (!isOpen || !activeGraph) return null;

  function clearErrors() {
    if (blockingIssues.length > 0) setBlockingIssues([]);
    if (errorMessage) setErrorMessage('');
  }

  function handleScopeChange(nextScope: string) {
    setScope(nextScope);
    // Reset scope-dependent selections so user doesn't carry invalid links across scopes
    setPrerequisites([]);
    setSubGuides([]);
    setSubTarget('');
    clearErrors();
  }

  function handleAddSubGuide() {
    if (!subTarget) return;
    const nextLine = subGuides.length + 1;
    setSubGuides((prev) => [
      ...prev,
      {
        guide: subTarget,
        adherence: subAdherence || adherences[0] || '',
        segment: `${nextLine}-${nextLine}`
      }
    ]);
    setSubTarget('');
    clearErrors();
  }

  function handleAddTag() {
    const trimmed = tagInput.trim();
    if (!trimmed || tags.includes(trimmed)) return;
    setTags((prev) => [...prev, trimmed]);
    setTagInput('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanId = guideId.trim();
    if (!cleanId) return;

    const targetFolder = folderMode === NEW_FOLDER_SENTINEL ? customFolder.trim() : folderMode;
    const title = formatGuideTitleFromId(cleanId);

    // Build a clean starter body with enough lines to cover attached sub-guide segments
    const bodyLines: string[] = [`# ${title}`];
    if (subGuides.length > 1) {
      for (let i = 1; i < subGuides.length; i++) {
        bodyLines.push(`Covers ${subGuides[i].guide}.`);
      }
    }

    setSubmitting(true);
    setBlockingIssues([]);
    setErrorMessage('');

    try {
      const res = await studio.createGuide({
        id: cleanId,
        folder_path: targetFolder,
        scope,
        body: bodyLines.join('\n'),
        prerequisites,
        sub_guides: isNonLeaf ? subGuides : [],
        tags
      });

      if (!res.saved) {
        const errs = (res.validation?.issues || []).filter((iss) => iss.severity === 'error');
        setBlockingIssues(errs);
        if (errs.length === 0) {
          setErrorMessage('Guide could not be created due to validation errors.');
        }
      }
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to create guide'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 bg-scrim-strong backdrop-blur-[2px] z-[9990] flex justify-center items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-guide-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          studio.closeNewGuideModal();
        }
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-[460px] max-w-full max-h-[86vh] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center shrink-0">
          <h2 id="new-guide-modal-title" className="m-0 font-serif text-[15px] font-semibold text-main">
            New Guide
          </h2>
          <button
            type="button"
            className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover"
            onClick={() => studio.closeNewGuideModal()}
            disabled={submitting}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Body (3 core fields + progressive disclosure) */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3.5">
          {/* 1. Name / ID */}
          <div className="flex flex-col gap-1">
            <label htmlFor="new-guide-id" className="field-label">
              Guide Name (ID)
            </label>
            <input
              id="new-guide-id"
              ref={idInputRef}
              type="text"
              value={guideId}
              onChange={(e) => {
                setGuideId(e.target.value);
                clearErrors();
              }}
              placeholder="e.g., pointers or memory_layout"
              className="input-field font-mono text-xs"
            />
            {duplicateGuide ? (
              <span className="text-[11px] text-status-error">
                Conflicts with existing guide "{duplicateGuide.id}". Guide names must be unique across all folders.
              </span>
            ) : (
              <span className="text-[10.5px] text-dim">
                Saved as <code className="font-mono text-muted">{guideId.trim() || '<name>'}.md</code>
              </span>
            )}
          </div>

          {/* 2. Scope + 3. Folder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="new-guide-scope" className="field-label">
                Scope
              </label>
              <select
                id="new-guide-scope"
                value={scope}
                onChange={(e) => handleScopeChange(e.target.value)}
                className="input-field text-xs"
              >
                {scopes.map((sc, idx) => (
                  <option key={sc} value={sc}>
                    {sc} {idx === 0 ? '(leaf)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="new-guide-folder" className="field-label">
                Folder
              </label>
              <select
                id="new-guide-folder"
                value={folderMode}
                onChange={(e) => {
                  setFolderMode(e.target.value);
                  clearErrors();
                }}
                className="input-field text-xs"
              >
                <option value="">(Workspace Root)</option>
                {studio.guideFolders.map((f) => (
                  <option key={f} value={f}>
                    {f}/
                  </option>
                ))}
                <option value={NEW_FOLDER_SENTINEL}>+ New folder…</option>
              </select>
            </div>
          </div>

          {folderMode === NEW_FOLDER_SENTINEL && (
            <div className="flex flex-col gap-1">
              <label htmlFor="new-guide-custom-folder" className="field-label">
                New Folder Path
              </label>
              <input
                id="new-guide-custom-folder"
                type="text"
                value={customFolder}
                onChange={(e) => {
                  setCustomFolder(e.target.value);
                  clearErrors();
                }}
                placeholder="e.g., 01_Fundamentals or guides"
                className="input-field font-mono text-xs"
              />
            </div>
          )}

          {/* Sub-Guides (auto-shown when require_subguides && non-leaf, optional at creation) */}
          {requiresSubGuides && (
            <div className="bg-primary/60 border border-border rounded-[5px] p-3 flex flex-col gap-2">
              <div className="flex justify-between items-center">
                <span className="field-label">Sub-Guides (Optional)</span>
                <span className="text-[10px] text-dim">
                  Recommended for {scope} — can be added later
                </span>
              </div>

              {subGuides.length > 0 && (
                <div className="flex flex-col gap-1">
                  {subGuides.map((sg, idx) => (
                    <div
                      key={`${sg.guide}-${idx}`}
                      className="flex items-center justify-between gap-2 bg-card border border-border rounded px-2 py-1 text-xs"
                    >
                      <span className="text-main truncate">{sg.guide}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono text-dim">{segmentLabel(sg.segment, 'L')}</span>
                        <span className="text-[10px] text-dim">{sg.adherence}</span>
                        <button
                          type="button"
                          className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs"
                          onClick={() =>
                            setSubGuides((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {eligibleSubGuides.length === 0 ? (
                <div className="text-[11.5px] text-muted">
                  No lower-scope guides exist yet. You can create this guide now and link{' '}
                  <strong className="font-semibold">
                    {scopes[Math.max(0, scopeLevel - 1)]}
                  </strong>{' '}
                  sub-guides later.
                </div>
              ) : (
                <div className="grid grid-cols-[1fr_100px_auto] gap-1.5 items-center">
                  <select
                    value={subTarget}
                    onChange={(e) => setSubTarget(e.target.value)}
                    className="input-field py-1 text-xs min-w-0"
                  >
                    <option value="">Select sub-guide…</option>
                    {eligibleSubGuides.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.id} ({g.scope})
                      </option>
                    ))}
                  </select>
                  <select
                    value={subAdherence}
                    onChange={(e) => setSubAdherence(e.target.value)}
                    className="input-field py-1 text-xs"
                  >
                    {adherences.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm shrink-0"
                    disabled={!subTarget}
                    onClick={handleAddSubGuide}
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Optional Progressive Disclosure */}
          <div className="border-t border-border pt-2.5">
            <button
              type="button"
              className="bg-transparent border-none p-0 text-xs text-muted hover:text-main flex items-center gap-1.5 font-medium"
              onClick={() => setShowOptional((v) => !v)}
            >
              <span className="text-[10px] text-dim">{showOptional ? '▾' : '▸'}</span>
              <span>
                {showOptional
                  ? 'Hide optional details'
                  : 'Optional details (tags, prerequisites)'}
              </span>
            </button>

            {showOptional && (
              <div className="mt-2.5 flex flex-col gap-3 bg-primary/50 border border-border rounded-[5px] p-3">
                {/* Tags */}
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">Tags</span>
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {tags.map((tg) => (
                        <span
                          key={tg}
                          className="inline-flex items-center gap-1 bg-card border border-border rounded px-2 py-0.5 text-[11px] text-main"
                        >
                          <span>{tg}</span>
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none"
                            onClick={() => setTags((prev) => prev.filter((t) => t !== tg))}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Add tag..."
                      className="input-field py-1 text-xs"
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm shrink-0"
                      onClick={handleAddTag}
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Prerequisites */}
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">Prerequisites ({scope})</span>
                  {prerequisites.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {prerequisites.map((p) => (
                        <span
                          key={p}
                          className="inline-flex items-center gap-1 bg-card border border-border rounded px-2 py-0.5 text-[11px] text-main"
                        >
                          <span>{p}</span>
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-danger p-0 text-xs leading-none"
                            onClick={() =>
                              setPrerequisites((prev) => prev.filter((item) => item !== p))
                            }
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {eligiblePrereqs.length === 0 ? (
                    <span className="text-[11px] text-dim italic">
                      No other {scope} guides available
                    </span>
                  ) : (
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setPrerequisites((prev) => [...prev, e.target.value]);
                          clearErrors();
                        }
                      }}
                      className="input-field py-1 text-xs"
                    >
                      <option value="">+ Add prerequisite…</option>
                      {eligiblePrereqs.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.id}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Inline Blocking Error Strip */}
        {(blockingIssues.length > 0 || errorMessage) && (
          <div className="px-4 py-2.5 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error max-h-28 overflow-y-auto shrink-0">
            <div className="flex justify-between items-center mb-1">
              <span className="font-semibold">Cannot create guide</span>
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
                  <li key={`${iss.code}-${idx}`}>{iss.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => studio.closeNewGuideModal()}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !guideId.trim() || Boolean(duplicateGuide)}
          >
            {submitting ? 'Creating…' : 'Create & Edit'}
          </button>
        </div>
      </form>
    </div>
  );
});

export default NewGuideModal;
