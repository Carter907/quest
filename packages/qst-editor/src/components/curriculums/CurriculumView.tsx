import { observer } from 'mobx-react-lite';
import BaseCurriculumView from '@qst/ui/components/curriculums/CurriculumView';
import { useStudio } from '../useStudio';
import { parsePlannedGuideTarget } from '../../stores/curriculumEditorHelpers';
import { keepEditorFocus } from '../keepEditorFocus';
import CurriculumUnitEditor from './CurriculumUnitEditor';

const CurriculumView = observer(function CurriculumView() {
  const studio = useStudio();
  const detail = studio.curriculum.selectedCurriculum;
  const error = studio.curriculum.curriculumsError;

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
              onClick={() => void studio.curriculum.reloadCurriculums()}
            >
              Retry Reload
            </button>
          </div>
        </div>
      </main>
    );
  }

  const editorSlot =
    studio.curriculum.isEditing && studio.curriculum.draft && detail ? (
      <main className="flex-1 bg-primary flex flex-col overflow-hidden min-w-0">
        <div className="bg-surface border-b border-border shrink-0">
          <div className="px-5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="m-0 font-serif text-[17px] font-semibold tracking-[-0.015em] text-main truncate">
                {studio.curriculum.activeDraftUnit
                  ? studio.curriculum.activeDraftUnit.title || '(Untitled Unit)'
                  : studio.curriculum.draft.title || detail.title}
              </h1>
              {studio.curriculum.isDraftDirty && (
                <span className="text-[10.5px] text-status-warn font-medium shrink-0">
                  ● Unsaved
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onMouseDown={keepEditorFocus}
                onClick={() => void studio.curriculum.revertDraft()}
                disabled={!studio.curriculum.canRevertDraft}
                title="Restore the version from when you started editing"
              >
                Revert
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => studio.curriculum.exitEditMode(false)}
                title="Exit Edit Mode (Ctrl+E)"
              >
                Done
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onMouseDown={keepEditorFocus}
                onClick={() => void studio.curriculum.saveDraft()}
                disabled={studio.curriculum.saving}
                title="Save Curriculum (Ctrl+S)"
              >
                {studio.curriculum.saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
          {studio.curriculum.externalConflict && (
            <div className="px-5 py-2 bg-status-warn/10 border-t border-status-warn/30 flex flex-wrap justify-between items-center gap-2 text-xs">
              <span className="text-status-warn font-medium">
                This curriculum was modified externally on disk. Your edits won’t be saved until
                you choose a version.
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm h-6 text-[11px]"
                  onClick={() => studio.curriculum.reloadDraftFromDisk()}
                >
                  Reload from Disk
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm h-6 text-[11px]"
                  onClick={() => studio.curriculum.keepLocalDraft()}
                >
                  Keep Local Edits
                </button>
              </div>
            </div>
          )}
          {studio.curriculum.saveError && (
            <div className="px-5 py-2 bg-status-error/10 border-t border-status-error/30 text-xs text-status-error whitespace-pre-line">
              {studio.curriculum.saveError}
            </div>
          )}
        </div>

        <CurriculumUnitEditor />
      </main>
    ) : undefined;

  return (
    <BaseCurriculumView
      editorSlot={editorSlot}
      headerActions={
        <>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => studio.curriculum.startEditing()}
            title="Edit Curriculum (Ctrl+E)"
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void studio.curriculum.reloadCurriculums()}
            title="Reload curriculums from disk"
          >
            Reload
          </button>
        </>
      }
      renderPlannedGuideAction={(g) => (
        <button
          type="button"
          className="px-2 py-0.5 rounded bg-card border border-border text-[10.5px] font-medium text-accent hover:border-accent/60 hover:bg-card-hover cursor-pointer transition-colors"
          onClick={() => {
            const target = parsePlannedGuideTarget(g as any);
            studio.curriculum.openPlannedGuideCreation(target.id, target.folder);
          }}
          title={`Create guide "${g.id}" in workspace`}
        >
          + Create Guide
        </button>
      )}
      emptySlot={
        <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
          <div className="max-w-md text-center flex flex-col items-center gap-3">
            <div className="text-sm font-semibold text-main">
              {studio.curriculum.curriculums.length === 0
                ? 'Create Your First Curriculum'
                : 'No Curriculum Selected'}
            </div>
            <p className="m-0 text-xs text-dim leading-relaxed">
              Organize weekly study units with linked knowledge-graph guides, readings, standalone
              quizzes, projects, and mastery sign-off gates.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => studio.curriculum.openNewCurriculumModal()}
            >
              + Create Curriculum
            </button>
          </div>
        </main>
      }
      emptyUnitsSlot={
        detail ? (
          <main className="flex-1 bg-primary flex items-center justify-center p-6 min-w-0">
            <div className="max-w-md text-center flex flex-col items-center gap-3">
              <div className="text-sm font-semibold text-main">{detail.title}</div>
              <p className="m-0 text-xs text-dim leading-relaxed">
                This curriculum has no units defined yet.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  studio.curriculum.startEditing();
                  studio.curriculum.addUnit();
                }}
              >
                + Edit &amp; Add First Unit
              </button>
            </div>
          </main>
        ) : undefined
      }
    />
  );
});

export default CurriculumView;
