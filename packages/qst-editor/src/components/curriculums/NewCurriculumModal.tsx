import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useStudio } from '../useStudio';
import {
  buildBlankStarter,
  buildGuidesSubsetStarter,
  buildTourStarter,
  slugifyCurriculumId,
  validateCurriculumIdInput
} from '../../stores/curriculumEditorHelpers';

const NEW_FOLDER_SENTINEL = '__NEW_FOLDER__';

type StarterMode = 'blank' | 'tour' | 'folder' | 'scope';

const NewCurriculumModal = observer(function NewCurriculumModal() {
  const studio = useStudio();
  const isOpen = studio.curriculum.showNewCurriculumModal;
  const activeGraph = studio.graph;

  const [title, setTitle] = useState('');
  const [curriculumId, setCurriculumId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [folderMode, setFolderMode] = useState('');
  const [customFolder, setCustomFolder] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [timeline, setTimeline] = useState('');

  const [starterMode, setStarterMode] = useState<StarterMode>('blank');
  const [selectedTour, setSelectedTour] = useState('');
  const [selectedGuideFolder, setSelectedGuideFolder] = useState('');
  const [selectedScope, setSelectedScope] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const tours = activeGraph?.tours || [];
  const guideFolders = studio.guideFolders || [];
  const scopes = activeGraph?.scopes || [];
  const curriculumFolders = studio.curriculum.curriculumFolders;
  const existingIds = useMemo(
    () => studio.curriculum.curriculums.map((c) => c.id),
    [studio.curriculum.curriculums]
  );

  useEffect(() => {
    if (!isOpen) return;
    setTitle('');
    setCurriculumId('');
    setIdTouched(false);
    const defFolder = studio.curriculum.newCurriculumDefaultFolder || '';
    if (defFolder && !curriculumFolders.includes(defFolder)) {
      setFolderMode(NEW_FOLDER_SENTINEL);
      setCustomFolder(defFolder);
    } else {
      setFolderMode(defFolder);
      setCustomFolder('');
    }
    setSubtitle('');
    setTimeline('');
    setStarterMode('blank');
    setSelectedTour(tours[0]?.name || '');
    setSelectedGuideFolder(guideFolders[0] || '');
    setSelectedScope(scopes[0] || '');
    setSubmitting(false);
    setErrorMessage('');

    const timer = setTimeout(() => {
      titleInputRef.current?.focus();
    }, 20);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        studio.curriculum.closeNewCurriculumModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting]);

  const matchingFolderGuides = useMemo(() => {
    if (!activeGraph || !selectedGuideFolder) return [];
    const prefix = `${selectedGuideFolder}/`;
    return activeGraph.guides.filter((g) => {
      const fp = (g.folder_path || '').replace(/\\/g, '/');
      return fp === selectedGuideFolder || fp.startsWith(prefix);
    });
  }, [activeGraph, selectedGuideFolder]);

  const matchingScopeGuides = useMemo(() => {
    if (!activeGraph || !selectedScope) return [];
    return activeGraph.guides.filter((g) => g.scope === selectedScope);
  }, [activeGraph, selectedScope]);

  const idError = useMemo(() => {
    if (!curriculumId.trim()) return null;
    return validateCurriculumIdInput(curriculumId, existingIds);
  }, [curriculumId, existingIds]);

  if (!isOpen || !activeGraph) return null;

  function handleTitleChange(val: string) {
    setTitle(val);
    if (!idTouched) {
      setCurriculumId(slugifyCurriculumId(val));
    }
    if (errorMessage) setErrorMessage('');
  }

  function handleIdChange(val: string) {
    setCurriculumId(val);
    setIdTouched(true);
    if (errorMessage) setErrorMessage('');
  }

  const resolvedFolder =
    folderMode === NEW_FOLDER_SENTINEL ? customFolder.trim() : folderMode.trim();

  const canSubmit =
    Boolean(title.trim()) &&
    Boolean(curriculumId.trim()) &&
    !idError &&
    !submitting &&
    (starterMode !== 'tour' || Boolean(selectedTour)) &&
    (starterMode !== 'folder' || Boolean(selectedGuideFolder)) &&
    (starterMode !== 'scope' || Boolean(selectedScope));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;

    const cleanId = curriculumId.trim();
    const cleanTitle = title.trim();
    const meta = {
      subtitle: subtitle.trim(),
      timeline: timeline.trim()
    };

    let payload;
    if (starterMode === 'tour') {
      const tour = tours.find((t) => t.name === selectedTour);
      payload = tour
        ? buildTourStarter(cleanId, cleanTitle, tour, meta)
        : buildBlankStarter(cleanId, cleanTitle, meta);
    } else if (starterMode === 'folder') {
      payload = buildGuidesSubsetStarter(
        cleanId,
        cleanTitle,
        selectedGuideFolder,
        matchingFolderGuides,
        meta
      );
    } else if (starterMode === 'scope') {
      payload = buildGuidesSubsetStarter(
        cleanId,
        cleanTitle,
        `${selectedScope} Guides`,
        matchingScopeGuides,
        meta
      );
    } else {
      payload = buildBlankStarter(cleanId, cleanTitle, meta);
    }

    setSubmitting(true);
    setErrorMessage('');
    try {
      await studio.curriculum.createCurriculum(resolvedFolder, payload);
    } catch (err: any) {
      setErrorMessage(String(err?.message || err || 'Failed to create curriculum'));
    } finally {
      setSubmitting(false);
    }
  }

  const starterOptions: Array<{
    id: StarterMode;
    label: string;
    desc: string;
    disabled?: boolean;
  }> = [
    { id: 'blank', label: 'Blank Track', desc: '1 starter unit' },
    {
      id: 'tour',
      label: 'From Graph Tour',
      desc: tours.length > 0 ? `${tours.length} tour${tours.length === 1 ? '' : 's'}` : 'No tours',
      disabled: tours.length === 0
    },
    {
      id: 'folder',
      label: 'From Guide Folder',
      desc:
        guideFolders.length > 0
          ? `${guideFolders.length} folder${guideFolders.length === 1 ? '' : 's'}`
          : 'No folders',
      disabled: guideFolders.length === 0
    },
    {
      id: 'scope',
      label: 'From Guide Scope',
      desc: `${scopes.length} scope${scopes.length === 1 ? '' : 's'}`,
      disabled: scopes.length === 0
    }
  ];

  const activeTourObj = tours.find((t) => t.name === selectedTour);

  return (
    <div
      className="fixed inset-0 bg-scrim-strong z-[9990] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          studio.curriculum.closeNewCurriculumModal();
        }
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-[500px] max-w-full max-h-[88vh] bg-surface border border-border rounded-[2px] shadow-[var(--shadow-popover)] flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-border bg-card flex justify-between items-center">
          <div>
            <h2 className="m-0 text-[13.5px] font-semibold text-main">New Curriculum</h2>
            <p className="m-0 mt-0.5 text-[11px] text-dim">
              Creates a YAML roadmap under <code className="font-mono">curriculums/</code> and opens Edit Mode.
            </p>
          </div>
          <button
            type="button"
            className="bg-transparent border-none text-dim text-xs px-1.5 py-0.5 rounded hover:text-main hover:bg-tint-hover cursor-pointer"
            onClick={() => studio.curriculum.closeNewCurriculumModal()}
            disabled={submitting}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3.5">
          {/* Title */}
          <div className="flex flex-col gap-1">
            <label htmlFor="new-curr-title" className="field-label">
              Curriculum Title <span className="text-status-error">*</span>
            </label>
            <input
              id="new-curr-title"
              ref={titleInputRef}
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="e.g., Operating Systems Foundations"
              className="input-field"
              disabled={submitting}
            />
          </div>

          {/* ID + Folder */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="new-curr-id" className="field-label">
                Track ID (filename) <span className="text-status-error">*</span>
              </label>
              <input
                id="new-curr-id"
                type="text"
                value={curriculumId}
                onChange={(e) => handleIdChange(e.target.value)}
                placeholder="operating-systems"
                className={`input-field font-mono text-xs ${idError ? 'border-status-error' : ''}`}
                disabled={submitting}
              />
              {idError ? (
                <span className="text-[10.5px] text-status-error">{idError}</span>
              ) : (
                <span className="text-[10px] font-mono text-dim truncate">
                  curriculums/{resolvedFolder ? `${resolvedFolder}/` : ''}
                  {curriculumId.trim() || 'track-id'}.yaml
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="new-curr-folder" className="field-label">
                Folder
              </label>
              <select
                id="new-curr-folder"
                value={folderMode}
                onChange={(e) => setFolderMode(e.target.value)}
                className="input-field text-xs"
                disabled={submitting}
              >
                <option value="">curriculums/ (root)</option>
                {curriculumFolders.map((f) => (
                  <option key={f} value={f}>
                    {f}/
                  </option>
                ))}
                <option value={NEW_FOLDER_SENTINEL}>+ New folder...</option>
              </select>
              {folderMode === NEW_FOLDER_SENTINEL && (
                <input
                  type="text"
                  value={customFolder}
                  onChange={(e) => setCustomFolder(e.target.value)}
                  placeholder="e.g., systems/core"
                  className="input-field font-mono text-xs mt-1"
                  disabled={submitting}
                />
              )}
            </div>
          </div>

          {/* Optional Subtitle & Timeline */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="new-curr-subtitle" className="field-label">
                Subtitle (optional)
              </label>
              <input
                id="new-curr-subtitle"
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Kernel concepts to userspace"
                className="input-field text-xs"
                disabled={submitting}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="new-curr-timeline" className="field-label">
                Timeline (optional)
              </label>
              <input
                id="new-curr-timeline"
                type="text"
                value={timeline}
                onChange={(e) => setTimeline(e.target.value)}
                placeholder="e.g., 4 weeks · 6 hrs/week"
                className="input-field text-xs"
                disabled={submitting}
              />
            </div>
          </div>

          {/* Starter Source */}
          <div className="flex flex-col gap-1.5 pt-1 border-t border-border-subtle">
            <span className="field-label">Starter Source</span>
            <div className="grid grid-cols-2 gap-1.5">
              {starterOptions.map((opt) => {
                const active = starterMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled || submitting}
                    onClick={() => setStarterMode(opt.id)}
                    className={`flex flex-col items-start gap-0.5 px-2.5 py-2 rounded-[4px] border text-left transition-colors duration-100 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? 'bg-selection border-accent text-main'
                        : 'bg-card border-border text-muted hover:bg-card-hover hover:text-main'
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label}</span>
                    <span className="text-[10px] text-dim">{opt.desc}</span>
                  </button>
                );
              })}
            </div>

            {starterMode === 'tour' && tours.length > 0 && (
              <div className="mt-1 bg-card border border-border rounded-[4px] p-2.5 flex flex-col gap-1.5">
                <label htmlFor="starter-tour-select" className="field-label">
                  Select Graph Tour
                </label>
                <select
                  id="starter-tour-select"
                  value={selectedTour}
                  onChange={(e) => setSelectedTour(e.target.value)}
                  className="input-field text-xs"
                  disabled={submitting}
                >
                  {tours.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({(t.guides || []).length} guides)
                    </option>
                  ))}
                </select>
                {activeTourObj && (
                  <span className="text-[10.5px] text-dim">
                    Seeds 1 unit with {(activeTourObj.guides || []).length} ordered guide
                    {(activeTourObj.guides || []).length === 1 ? '' : 's'} from this tour.
                  </span>
                )}
              </div>
            )}

            {starterMode === 'folder' && guideFolders.length > 0 && (
              <div className="mt-1 bg-card border border-border rounded-[4px] p-2.5 flex flex-col gap-1.5">
                <label htmlFor="starter-folder-select" className="field-label">
                  Select Guide Folder
                </label>
                <select
                  id="starter-folder-select"
                  value={selectedGuideFolder}
                  onChange={(e) => setSelectedGuideFolder(e.target.value)}
                  className="input-field text-xs"
                  disabled={submitting}
                >
                  {guideFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}/
                    </option>
                  ))}
                </select>
                <span className="text-[10.5px] text-dim">
                  Seeds 1 unit with {matchingFolderGuides.length} guide
                  {matchingFolderGuides.length === 1 ? '' : 's'} in this folder.
                </span>
              </div>
            )}

            {starterMode === 'scope' && scopes.length > 0 && (
              <div className="mt-1 bg-card border border-border rounded-[4px] p-2.5 flex flex-col gap-1.5">
                <label htmlFor="starter-scope-select" className="field-label">
                  Select Guide Scope
                </label>
                <select
                  id="starter-scope-select"
                  value={selectedScope}
                  onChange={(e) => setSelectedScope(e.target.value)}
                  className="input-field text-xs"
                  disabled={submitting}
                >
                  {scopes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <span className="text-[10.5px] text-dim">
                  Seeds 1 unit with {matchingScopeGuides.length} guide
                  {matchingScopeGuides.length === 1 ? '' : 's'} matching scope &ldquo;{selectedScope}&rdquo;.
                </span>
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="text-xs text-status-error bg-status-error/10 border border-status-error/35 rounded-[4px] px-3 py-2 whitespace-pre-line">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-border bg-card flex justify-end items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => studio.curriculum.closeNewCurriculumModal()}
            disabled={submitting}
          >
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
            {submitting ? 'Creating...' : 'Create & Edit'}
          </button>
        </div>
      </form>
    </div>
  );
});

export default NewCurriculumModal;
