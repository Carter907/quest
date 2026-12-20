import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import {
  defaultManifestDraft,
  moveArrayItem,
  slugifyFolderName,
  type ManifestDraft
} from '../../stores/graphHelpers';

const NewGraphModal = observer(function NewGraphModal() {
  const isOpen = studio.showNewGraphModal;

  const [parentDir, setParentDir] = useState('');
  const [folderName, setFolderName] = useState('');
  const [folderTouched, setFolderTouched] = useState(false);
  const [draft, setDraft] = useState<ManifestDraft>(() => defaultManifestDraft());
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [newScope, setNewScope] = useState('');
  const [newAdherence, setNewAdherence] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFolderName('');
    setFolderTouched(false);
    setDraft(defaultManifestDraft());
    setShowAdvanced(false);
    setNewScope('');
    setNewAdherence('');
    setErrors([]);
    setSubmitting(false);

    // Pre-fill parent directory from currently open workspace's parent if available
    if (studio.graphDir) {
      const normalized = studio.graphDir.replace(/[\\/]+$/, '');
      const lastSep = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
      if (lastSep > 0) {
        setParentDir(normalized.slice(0, lastSep));
      }
    }

    const timer = setTimeout(() => {
      titleInputRef.current?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        studio.closeNewGraphModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  function handleTitleChange(val: string) {
    setDraft((prev) => ({ ...prev, title: val }));
    if (!folderTouched) {
      setFolderName(slugifyFolderName(val));
    }
    if (errors.length > 0) setErrors([]);
  }

  async function handleBrowseParent() {
    const picked = await studio.selectParentDirectory();
    if (picked) {
      setParentDir(picked);
      if (errors.length > 0) setErrors([]);
    }
  }

  function handleAddScope() {
    const trimmed = newScope.trim();
    if (!trimmed || draft.scopes.includes(trimmed)) return;
    setDraft((prev) => ({ ...prev, scopes: [...prev.scopes, trimmed] }));
    setNewScope('');
  }

  function handleAddAdherence() {
    const trimmed = newAdherence.trim();
    if (!trimmed || draft.adherences.includes(trimmed)) return;
    setDraft((prev) => ({ ...prev, adherences: [...prev.adherences, trimmed] }));
    setNewAdherence('');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const localErrors: string[] = [];
    if (!draft.title.trim()) localErrors.push('Graph title is required.');
    if (!parentDir.trim()) localErrors.push('Choose a parent directory for the new workspace.');
    if (!folderName.trim()) localErrors.push('Folder name is required.');
    if (localErrors.length > 0) {
      setErrors(localErrors);
      return;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      const res = await studio.createGraphWorkspace(parentDir.trim(), folderName.trim(), {
        title: draft.title.trim(),
        description: draft.description.trim(),
        scopes: draft.scopes,
        adherences: draft.adherences,
        relaxed_subguides: draft.relaxed_subguides,
        strict_coverage: draft.strict_coverage,
        require_subguides: draft.require_subguides,
        tours: []
      });

      if (!res.saved) {
        const msgs = (res.validation?.issues || [])
          .filter((iss) => iss.severity === 'error')
          .map((iss) => iss.message);
        setErrors(msgs.length > 0 ? msgs : ['Workspace could not be created due to validation errors.']);
      }
    } catch (err: any) {
      setErrors([String(err?.message || err || 'Failed to create workspace')]);
    } finally {
      setSubmitting(false);
    }
  }

  const sep = parentDir.includes('\\') && !parentDir.includes('/') ? '\\' : '/';
  const previewPath =
    parentDir.trim() && folderName.trim()
      ? `${parentDir.replace(/[\\/]+$/, '')}${sep}${folderName.trim()}${sep}manifest.yaml`
      : '';

  return (
    <div
      className="fixed inset-0 bg-[var(--scrim-strong-bg)] backdrop-blur-[2px] z-[9990] flex justify-center items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-graph-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          studio.closeNewGraphModal();
        }
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-[500px] max-w-full max-h-[88vh] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center shrink-0">
          <div>
            <h2 id="new-graph-modal-title" className="m-0 font-serif text-[15px] font-semibold text-main">
              Create New Knowledge Graph
            </h2>
            <p className="m-0 mt-0.5 text-[11px] text-dim">
              Initializes a standalone workspace with <code className="font-mono text-muted">manifest.yaml</code>
            </p>
          </div>
          <button
            type="button"
            className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover"
            onClick={() => studio.closeNewGraphModal()}
            disabled={submitting}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3.5">
          <div className="flex flex-col gap-1">
            <label htmlFor="new-graph-title" className="field-label">
              Graph Title
            </label>
            <input
              id="new-graph-title"
              ref={titleInputRef}
              type="text"
              value={draft.title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="e.g., Systems Programming"
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_180px] gap-2.5">
            <div className="flex flex-col gap-1 min-w-0">
              <label htmlFor="new-graph-parent" className="field-label">
                Parent Directory
              </label>
              <div className="flex gap-1.5">
                <input
                  id="new-graph-parent"
                  type="text"
                  value={parentDir}
                  onChange={(e) => {
                    setParentDir(e.target.value);
                    if (errors.length > 0) setErrors([]);
                  }}
                  placeholder="Choose folder..."
                  className="input-field font-mono text-xs min-w-0"
                />
                <button
                  type="button"
                  className="btn btn-secondary shrink-0 px-2.5"
                  onClick={() => void handleBrowseParent()}
                >
                  Browse…
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="new-graph-folder" className="field-label">
                Folder Name
              </label>
              <input
                id="new-graph-folder"
                type="text"
                value={folderName}
                onChange={(e) => {
                  setFolderTouched(true);
                  setFolderName(e.target.value);
                  if (errors.length > 0) setErrors([]);
                }}
                placeholder="my-graph"
                className="input-field font-mono text-xs"
              />
            </div>
          </div>

          {previewPath && (
            <div
              className="text-[11px] font-mono text-dim bg-primary border border-border-subtle rounded px-2.5 py-1.5 truncate"
              title={previewPath}
            >
              {previewPath}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label htmlFor="new-graph-desc" className="field-label">
              Description <span className="font-normal lowercase text-dim">(optional)</span>
            </label>
            <textarea
              id="new-graph-desc"
              rows={2}
              value={draft.description}
              onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Short summary of what this knowledge graph covers..."
              className="input-field textarea text-xs"
            />
          </div>

          {/* Progressive Disclosure for Defaults */}
          <div className="border-t border-border pt-2.5">
            <button
              type="button"
              className="bg-transparent border-none p-0 text-xs text-muted hover:text-main flex items-center gap-1.5 font-medium"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span className="text-[10px] text-dim">{showAdvanced ? '▾' : '▸'}</span>
              <span>
                {showAdvanced
                  ? 'Hide scopes, adherences & strictness'
                  : `Customize defaults (${draft.scopes.join(' → ')})`}
              </span>
            </button>

            {showAdvanced && (
              <div className="mt-3 flex flex-col gap-3.5 bg-primary/60 border border-border rounded-[5px] p-3">
                {/* Scopes Ladder */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between items-center">
                    <span className="field-label">Scopes (Leaf → Highest)</span>
                    <span className="text-[10px] text-dim">Ordered lowest to highest</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {draft.scopes.map((sc, idx) => (
                      <div
                        key={`${sc}-${idx}`}
                        className="flex items-center justify-between gap-2 bg-card border border-border rounded px-2 py-1 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono text-dim w-4">{idx}</span>
                          <span className="text-main font-medium truncate">{sc}</span>
                          {idx === 0 && (
                            <span className="text-[9px] uppercase text-dim bg-surface border border-border px-1 rounded">
                              leaf
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25"
                            disabled={idx === 0}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                scopes: moveArrayItem(prev.scopes, idx, idx - 1)
                              }))
                            }
                            title="Move lower"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-main px-1 text-[11px] disabled:opacity-25"
                            disabled={idx === draft.scopes.length - 1}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                scopes: moveArrayItem(prev.scopes, idx, idx + 1)
                              }))
                            }
                            title="Move higher"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-danger px-1 text-[11px] disabled:opacity-25"
                            disabled={draft.scopes.length <= 1}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                scopes: prev.scopes.filter((_, i) => i !== idx)
                              }))
                            }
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
                      placeholder="Add scope..."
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

                {/* Adherences */}
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">Adherences</span>
                  <div className="flex flex-wrap gap-1">
                    {draft.adherences.map((adh, idx) => (
                      <span
                        key={`${adh}-${idx}`}
                        className="inline-flex items-center gap-1 bg-card border border-border rounded px-2 py-0.5 text-[11px] text-main"
                      >
                        <span>{adh}</span>
                        {draft.adherences.length > 1 && (
                          <button
                            type="button"
                            className="bg-transparent border-none text-dim hover:text-danger p-0 text-[11px] leading-none"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                adherences: prev.adherences.filter((_, i) => i !== idx)
                              }))
                            }
                            title={`Remove ${adh}`}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newAdherence}
                      onChange={(e) => setNewAdherence(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddAdherence();
                        }
                      }}
                      placeholder="Add adherence..."
                      className="input-field py-1 text-xs"
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm shrink-0"
                      onClick={handleAddAdherence}
                    >
                      Add
                    </button>
                  </div>
                </div>

                {/* Strictness Flags */}
                <div className="flex flex-col gap-1.5">
                  <span className="field-label">Strictness Rules</span>
                  <label className="flex items-center gap-2 text-xs text-body cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.require_subguides}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, require_subguides: e.target.checked }))
                      }
                    />
                    <span>Require sub-guides on non-leaf scopes</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-body cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.relaxed_subguides}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, relaxed_subguides: e.target.checked }))
                      }
                    />
                    <span>Allow skipping scope levels (relaxed sub-guides)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-body cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.strict_coverage}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, strict_coverage: e.target.checked }))
                      }
                    />
                    <span>Require 100% body line coverage on non-leaf guides</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Inline Blocking Error Strip */}
        {errors.length > 0 && (
          <div className="px-4 py-2.5 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error flex flex-col gap-1 shrink-0">
            <div className="flex justify-between items-center">
              <span className="font-semibold">Cannot create workspace</span>
              <button
                type="button"
                className="bg-transparent border-none text-status-error/80 hover:text-status-error text-[11px] p-0"
                onClick={() => setErrors([])}
              >
                Dismiss
              </button>
            </div>
            <ul className="m-0 pl-4 flex flex-col gap-0.5">
              {errors.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end items-center gap-2 shrink-0">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => studio.closeNewGraphModal()}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !draft.title.trim() || !parentDir.trim() || !folderName.trim()}
          >
            {submitting ? 'Creating…' : 'Create Graph'}
          </button>
        </div>
      </form>
    </div>
  );
});

export default NewGraphModal;
