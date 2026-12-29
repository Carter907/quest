import {
  action,
  computed,
  makeObservable,
  observable,
  override,
  runInAction
} from 'mobx';
import {
  CurriculumStore,
  type CurriculumStoreHost
} from '@qst/ui/stores/curriculumStore';
import type { curriculum as uiCurriculum } from '@qst/ui/models';
import type { curriculum } from '../models';
import { ChangedError, errorText, type StudioClient } from '../studioClient';
import {
  createCurriculumDraft,
  createEmptyUnitDraft,
  draftToCurriculumInput,
  getCurriculumFolders,
  serializeCurriculumDraft,
  serializeTrimmedDraft,
  validateCurriculumDraft,
  type CurriculumDraft,
  type UnitDraft
} from './curriculumEditorHelpers';

export type CurriculumLifecycleModalState =
  | { kind: 'rename'; curriculumId: string }
  | { kind: 'move'; curriculumId: string }
  | { kind: 'duplicate'; curriculumId: string }
  | { kind: 'reset'; curriculumId: string }
  | { kind: 'delete'; curriculumId: string };

export interface CurriculumUnsavedGuard {
  label: string;
  reason: 'save-failed' | 'disk-conflict';
  message: string;
  onProceed: () => Promise<void> | void;
}

export interface StudioCurriculumStoreHost extends CurriculumStoreHost {
  readonly client: StudioClient;
  readonly graphDir: string;
  curriculumInspectorOpen: boolean;
  showToast(
    message: string,
    opts?: { detail?: string; tone?: 'info' | 'success' | 'warning' | 'error' }
  ): void;
  openNewGuideModal(defaultFolder?: string, defaultId?: string): void;
  /** Called after the editor changes a curriculum file, which can add or fix problems in the graph. */
  onCurriculumsMutated(): void;
}

/** Serializes the editable content of a curriculum, so two versions can be compared. */
function serializeDetail(detail: uiCurriculum.CurriculumDetailDTO): string {
  return serializeCurriculumDraft(createCurriculumDraft(detail));
}

/** `CurriculumStore` holds the learner's type, which leaves out the revision that `StudioClient` always sends. */
function revisionOf(detail: uiCurriculum.CurriculumDetailDTO): string {
  return (detail as curriculum.CurriculumDetailDTO).revision;
}

export class StudioCurriculumStore extends CurriculumStore {
  private readonly studioHost: StudioCurriculumStoreHost;
  private activeSave: Promise<boolean> | null = null;

  curriculumsError: string = '';
  isEditing: boolean = false;
  draft: CurriculumDraft | null = null;
  draftBaseline: string = '';
  /** The curriculum's content as last read from or written to disk. */
  diskContent: string = '';
  /** Its content when editing started, or when it last changed outside the editor. */
  originalContent: string = '';
  /** The revision of that version, which a save must be based on. */
  private diskRevision: string = '';
  externalConflict: boolean = false;
  saving: boolean = false;
  saveError: string = '';

  showNewCurriculumModal: boolean = false;
  newCurriculumDefaultFolder: string = '';
  lifecycleModal: CurriculumLifecycleModalState | null = null;
  pendingUnsavedGuard: CurriculumUnsavedGuard | null = null;

  constructor(host: StudioCurriculumStoreHost) {
    super(host);
    this.studioHost = host;
    makeObservable(this, {
      curriculumsError: observable,
      isEditing: observable,
      draft: observable,
      draftBaseline: observable,
      diskContent: observable,
      originalContent: observable,
      externalConflict: observable,
      saving: observable,
      saveError: observable,
      showNewCurriculumModal: observable,
      newCurriculumDefaultFolder: observable,
      lifecycleModal: observable,
      pendingUnsavedGuard: observable,
      isDraftDirty: computed,
      canRevertDraft: computed,
      curriculumFolders: computed,
      activeDraftUnit: computed,
      clearEditState: action.bound,
      runWithUnsavedGuard: action.bound,
      cancelUnsavedGuard: action.bound,
      discardAndProceedUnsavedGuard: action.bound,
      saveAndProceedUnsavedGuard: action.bound,
      startEditing: action.bound,
      exitEditMode: action.bound,
      autoSaveDraft: action.bound,
      revertDraft: action.bound,
      reloadDraftFromDisk: action.bound,
      keepLocalDraft: action.bound,
      updateDraft: action.bound,
      addUnit: action.bound,
      removeUnit: action.bound,
      moveUnit: action.bound,
      saveDraft: action.bound,
      openNewCurriculumModal: action.bound,
      closeNewCurriculumModal: action.bound,
      openLifecycleModal: action.bound,
      closeLifecycleModal: action.bound,
      createCurriculum: action.bound,
      renameCurriculum: action.bound,
      moveCurriculum: action.bound,
      duplicateCurriculum: action.bound,
      resetCurriculumProgress: action.bound,
      deleteCurriculum: action.bound,
      loadCurriculums: action.bound,
      refreshInPlace: action.bound,
      reloadCurriculums: action.bound,
      selectCurriculum: override,
      openPlannedGuideCreation: action.bound
    });
  }

  get isDraftDirty(): boolean {
    if (!this.isEditing || !this.draft) return false;
    return serializeCurriculumDraft(this.draft) !== this.draftBaseline;
  }

  get canRevertDraft(): boolean {
    if (!this.isEditing || !this.draft || this.externalConflict) return false;
    return this.isDraftDirty || this.diskContent !== this.originalContent;
  }

  get curriculumFolders(): string[] {
    return getCurriculumFolders(this.curriculums);
  }

  get activeDraftUnit(): UnitDraft | null {
    const units = this.draft?.units || [];
    if (units.length === 0) return null;
    return units.find((u) => u.id === this.selectedUnitId) || units[0];
  }

  clearEditState() {
    this.isEditing = false;
    this.draft = null;
    this.draftBaseline = '';
    this.diskContent = '';
    this.diskRevision = '';
    this.originalContent = '';
    this.externalConflict = false;
    this.saving = false;
    this.saveError = '';
  }

  /** Starts a fresh draft from the selected curriculum, which must match the file on disk. */
  private loadDraft() {
    if (!this.selectedCurriculum) return;
    const fresh = createCurriculumDraft(this.selectedCurriculum);
    this.draft = fresh;
    this.draftBaseline = serializeCurriculumDraft(fresh);
    this.diskContent = this.draftBaseline;
    this.diskRevision = revisionOf(this.selectedCurriculum);
    this.originalContent = this.draftBaseline;
    this.externalConflict = false;
    this.saveError = '';
  }

  /**
   * Saves any edits, then continues. Asks what to do only if continuing would lose edits.
   */
  async runWithUnsavedGuard(label: string, onProceed: () => Promise<void> | void) {
    if ((this.isDraftDirty || this.activeSave) && !(await this.flushDraft())) {
      this.promptUnsavedChanges(label, onProceed);
      return;
    }
    await onProceed();
  }

  private promptUnsavedChanges(label: string, onProceed: () => Promise<void> | void) {
    runInAction(() => {
      this.pendingUnsavedGuard = {
        label,
        onProceed,
        reason: this.externalConflict ? 'disk-conflict' : 'save-failed',
        message: this.saveError
      };
    });
  }

  /** Saves until no edits remain. Returns false if some edits couldn't be saved. */
  async flushDraft(): Promise<boolean> {
    while (this.isDraftDirty || this.activeSave) {
      if (this.externalConflict) return false;
      const saved = await this.saveDraft({ automatic: true });
      if (!saved) return !this.isDraftDirty;
    }
    return true;
  }

  /** Saves after focus leaves the editor, unless the user has to make a choice first. */
  autoSaveDraft() {
    if (!this.isDraftDirty || this.externalConflict || this.pendingUnsavedGuard) return;
    if (this.activeSave) {
      // Pick up edits made during that save, but don't retry right away if it failed.
      void this.activeSave.then((saved) => {
        if (saved) this.autoSaveDraft();
      });
      return;
    }
    void this.saveDraft({ automatic: true });
  }

  cancelUnsavedGuard() {
    this.pendingUnsavedGuard = null;
  }

  discardAndProceedUnsavedGuard() {
    const guard = this.pendingUnsavedGuard;
    this.pendingUnsavedGuard = null;
    this.clearEditState();
    void guard?.onProceed();
  }

  async saveAndProceedUnsavedGuard() {
    const guard = this.pendingUnsavedGuard;
    if (!guard) return;
    if (guard.reason === 'disk-conflict') this.keepLocalDraft();
    if (!(await this.saveDraft())) {
      this.promptUnsavedChanges(guard.label, guard.onProceed);
      return;
    }
    runInAction(() => {
      this.pendingUnsavedGuard = null;
    });
    await guard.onProceed();
  }

  startEditing() {
    if (!this.selectedCurriculum) return;
    this.loadDraft();
    this.isEditing = true;
    const units = this.draft?.units || [];
    if (units.length > 0 && !units.some((u) => u.id === this.selectedUnitId)) {
      this.selectedUnitId = units[0].id;
    }
  }

  exitEditMode(force = false) {
    if (!this.isEditing) return;
    if (force || !this.isDraftDirty) {
      this.clearEditState();
      return;
    }
    void this.runWithUnsavedGuard('exit edit mode', () => {
      this.clearEditState();
    });
  }

  /** Drops local edits after an outside change. */
  reloadDraftFromDisk() {
    if (!this.isEditing) return;
    this.loadDraft();
    this.studioHost.setStatusMessage(`Reloaded "${this.selectedCurriculumId}" from disk`);
  }

  /** Keeps local edits after an outside change, so the next save replaces that change. */
  keepLocalDraft() {
    if (!this.draft || !this.selectedCurriculum) return;
    this.diskContent = serializeDetail(this.selectedCurriculum);
    this.diskRevision = revisionOf(this.selectedCurriculum);
    this.draftBaseline = this.diskContent;
    this.originalContent = this.diskContent;
    this.externalConflict = false;
    this.studioHost.setStatusMessage('Keeping local edits');
  }

  /**
   * Compares the version just read from disk with the one being edited. Loads it if there are
   * no edits, or flags a conflict if there are. Returns whether the file had changed.
   */
  private handleDiskVersion(detail: uiCurriculum.CurriculumDetailDTO): boolean {
    if (!this.isEditing) return false;
    if (serializeDetail(detail) === this.diskContent) {
      // Its comments or formatting may have changed, which gives the file a new revision.
      this.diskRevision = revisionOf(detail);
      return false;
    }
    runInAction(() => {
      this.setRawDetail(detail);
      if (this.isDraftDirty) {
        this.externalConflict = true;
        this.studioHost.setStatusMessage(`"${detail.id}" was modified externally on disk`);
      } else {
        this.loadDraft();
      }
    });
    return true;
  }

  updateDraft(mutator: (draft: CurriculumDraft) => void) {
    if (!this.draft) return;
    mutator(this.draft);
    if (this.saveError) this.saveError = '';
  }

  addUnit() {
    if (!this.draft) return;
    const existingIds = this.draft.units.map((u) => u.id);
    const unit = createEmptyUnitDraft(existingIds, this.draft.units.length);
    this.draft.units.push(unit);
    this.selectedUnitId = unit.id;
    if (this.saveError) this.saveError = '';
  }

  removeUnit(unitId: string) {
    if (!this.draft) return;
    const idx = this.draft.units.findIndex((u) => u.id === unitId);
    if (idx === -1) return;
    this.draft.units.splice(idx, 1);
    if (this.selectedUnitId === unitId) {
      const fallback = this.draft.units[Math.min(idx, this.draft.units.length - 1)];
      this.selectedUnitId = fallback?.id || '';
    }
    if (this.saveError) this.saveError = '';
  }

  moveUnit(unitId: string, direction: -1 | 1) {
    if (!this.draft) return;
    const idx = this.draft.units.findIndex((u) => u.id === unitId);
    const target = idx + direction;
    if (idx === -1 || target < 0 || target >= this.draft.units.length) return;
    const [item] = this.draft.units.splice(idx, 1);
    this.draft.units.splice(target, 0, item);
  }

  /**
   * Saves the open draft. If a save is already running, waits for it and then saves again
   * only if edits remain. Automatic saves show no pop-ups. No save replaces an outside change.
   */
  async saveDraft(options?: { automatic?: boolean }): Promise<boolean> {
    if (this.activeSave) {
      const saved = await this.activeSave;
      return this.isDraftDirty ? this.saveDraft(options) : saved;
    }
    return this.trackSave(this.writeDraft({ automatic: options?.automatic }));
  }

  /** Restores and saves the curriculum as it was when editing started. */
  async revertDraft(): Promise<boolean> {
    while (this.activeSave) await this.activeSave;
    if (!this.canRevertDraft) return false;
    return this.trackSave(this.writeDraft({ revert: true }));
  }

  private async trackSave(save: Promise<boolean>): Promise<boolean> {
    this.activeSave = save;
    try {
      return await save;
    } finally {
      if (this.activeSave === save) this.activeSave = null;
    }
  }

  private async writeDraft(options: {
    automatic?: boolean;
    revert?: boolean;
  }): Promise<boolean> {
    const graphDir = this.studioHost.graphDir;
    const curriculumId = this.selectedCurriculumId;
    if (!graphDir || !this.draft || !curriculumId) return false;
    const isCurrent = () =>
      this.studioHost.graphDir === graphDir && this.selectedCurriculumId === curriculumId;

    runInAction(() => {
      this.saving = true;
      this.saveError = '';
    });
    try {
      /** Checks the file itself, because the watcher reports outside changes late or not at all. */
      const canStillSave = async () => {
        const diskDetail = await this.studioHost.backend.loadCurriculum(curriculumId);
        return isCurrent() && Boolean(this.draft) && !this.handleDiskVersion(diskDetail);
      };
      if (options.revert) {
        // Check first, because reverting replaces the edits that a conflict would have to keep.
        if (!(await canStillSave())) return false;
        runInAction(() => {
          this.draft = JSON.parse(this.originalContent) as CurriculumDraft;
        });
      }
      const errors = validateCurriculumDraft(this.draft);
      if (errors.length > 0) {
        runInAction(() => {
          this.saveError = errors[0];
        });
        return false;
      }

      const payload = draftToCurriculumInput(this.draft);
      const submitted = serializeCurriculumDraft(this.draft);
      const send = () =>
        this.studioHost.client.saveCurriculum(graphDir, curriculumId, {
          ...payload,
          base_revision: this.diskRevision
        });
      let updated: curriculum.CurriculumDetailDTO;
      try {
        updated = await send();
      } catch (err) {
        if (!(err instanceof ChangedError)) throw err;
        if (!(await canStillSave())) return false;
        updated = await send();
      }
      const list = await this.studioHost.client.listCurriculums(graphDir);
      if (this.studioHost.graphDir !== graphDir) return true;

      runInAction(() => {
        this.setSummaries(list);
        this.setRawDetail(updated);
        if (this.draft && isCurrent()) {
          const fresh = createCurriculumDraft(updated);
          this.diskContent = serializeCurriculumDraft(fresh);
          this.diskRevision = updated.revision;
          this.externalConflict = false;
          if (serializeCurriculumDraft(this.draft) !== submitted) {
            // Keep edits made during the save, and compare them with what was saved.
            this.draftBaseline = this.diskContent;
          } else if (serializeTrimmedDraft(this.draft) === this.diskContent) {
            // Keep spaces that saving trims, or they would vanish while someone is typing.
            this.draftBaseline = submitted;
          } else {
            this.draft = fresh;
            this.draftBaseline = this.diskContent;
          }
        }
        this.studioHost.setStatusMessage(
          `${options.revert ? 'Reverted' : 'Saved'} curriculum "${updated.title}"`
        );
        if (!options.automatic) {
          this.studioHost.showToast(
            `${options.revert ? 'Reverted' : 'Saved'} "${updated.title}"`,
            { tone: 'success' }
          );
        }
      });
      this.studioHost.onCurriculumsMutated();
      return true;
    } catch (err: any) {
      runInAction(() => {
        if (isCurrent()) {
          this.saveError = String(err?.message || err || 'Failed to save curriculum');
        }
      });
      return false;
    } finally {
      runInAction(() => {
        this.saving = false;
      });
    }
  }

  openNewCurriculumModal(defaultFolder = '') {
    void this.runWithUnsavedGuard('create a new curriculum', () => {
      this.newCurriculumDefaultFolder = defaultFolder;
      this.showNewCurriculumModal = true;
    });
  }

  closeNewCurriculumModal() {
    this.showNewCurriculumModal = false;
  }

  openLifecycleModal(kind: CurriculumLifecycleModalState['kind'], curriculumId: string) {
    if (!curriculumId) return;
    const actionLabel =
      kind === 'rename'
        ? `rename "${curriculumId}"`
        : kind === 'move'
          ? `move "${curriculumId}"`
          : kind === 'duplicate'
            ? `duplicate "${curriculumId}"`
            : kind === 'reset'
              ? `reset progress for "${curriculumId}"`
              : `delete "${curriculumId}"`;

    void this.runWithUnsavedGuard(actionLabel, () => {
      this.lifecycleModal = { kind, curriculumId };
    });
  }

  closeLifecycleModal() {
    this.lifecycleModal = null;
  }

  async getCheckCount(curriculumId: string): Promise<number> {
    if (!this.studioHost.graphDir || !curriculumId) return 0;
    try {
      return await this.studioHost.client.getCurriculumCheckCount(
        this.studioHost.graphDir,
        curriculumId
      );
    } catch {
      return 0;
    }
  }

  async createCurriculum(
    folderPath: string,
    input: curriculum.CurriculumInputDTO
  ): Promise<curriculum.CurriculumDetailDTO> {
    if (!this.studioHost.graphDir) throw new Error('No workspace loaded');
    const created = await this.studioHost.client.createCurriculum(this.studioHost.graphDir, {
      folder_path: folderPath,
      curriculum: input
    });
    const list = await this.studioHost.client.listCurriculums(this.studioHost.graphDir);
    runInAction(() => {
      this.setSummaries(list);
      this.setRawDetail(created);
      this.curriculumsError = '';
      this.showNewCurriculumModal = false;
      this.selectedCurriculumId = created.id;
      this.selectedUnitId = created.units[0]?.id || '';
      this.studioHost.workspaceMode = 'curriculums';
      this.startEditing();
      this.studioHost.setStatusMessage(`Created curriculum "${created.title}"`);
      this.studioHost.showToast(`Created "${created.title}"`, { tone: 'success' });
    });
    this.studioHost.onCurriculumsMutated();
    return created;
  }

  async renameCurriculum(oldId: string, newId: string) {
    if (!this.studioHost.graphDir) throw new Error('No workspace loaded');
    const res = await this.studioHost.client.renameCurriculum(
      this.studioHost.graphDir,
      oldId,
      newId
    );
    await this.loadHistory();
    await this.refreshInPlace(res.new_id, this.selectedCurriculumId === oldId);
    runInAction(() => {
      this.lifecycleModal = null;
      const detail =
        res.migrated_checks > 0
          ? `Migrated ${res.migrated_checks} saved progress checkmark${res.migrated_checks === 1 ? '' : 's'}`
          : undefined;
      this.studioHost.setStatusMessage(`Renamed curriculum "${oldId}" → "${res.new_id}"`);
      this.studioHost.showToast(`Renamed "${oldId}" → "${res.new_id}"`, {
        detail,
        tone: 'success'
      });
    });
    this.studioHost.onCurriculumsMutated();
    return res;
  }

  async moveCurriculum(curriculumId: string, targetFolder: string) {
    if (!this.studioHost.graphDir) throw new Error('No workspace loaded');
    const moved = await this.studioHost.client.moveCurriculum(
      this.studioHost.graphDir,
      curriculumId,
      targetFolder
    );
    await this.refreshInPlace();
    runInAction(() => {
      this.lifecycleModal = null;
      const dest = targetFolder ? `curriculums/${targetFolder}/` : 'curriculums/';
      this.studioHost.setStatusMessage(`Moved "${moved.title}" to ${dest}`);
      this.studioHost.showToast(`Moved "${moved.title}"`, { detail: dest, tone: 'success' });
    });
    this.studioHost.onCurriculumsMutated();
    return moved;
  }

  async duplicateCurriculum(
    sourceId: string,
    newId: string,
    newTitle: string,
    targetFolder: string
  ) {
    if (!this.studioHost.graphDir) throw new Error('No workspace loaded');
    const dup = await this.studioHost.client.duplicateCurriculum(
      this.studioHost.graphDir,
      sourceId,
      newId,
      newTitle,
      targetFolder
    );
    await this.refreshInPlace(dup.id, true);
    runInAction(() => {
      this.lifecycleModal = null;
      this.clearEditState();
      this.studioHost.setStatusMessage(`Duplicated curriculum as "${dup.title}"`);
      this.studioHost.showToast(`Duplicated as "${dup.title}"`, { tone: 'success' });
    });
    this.studioHost.onCurriculumsMutated();
    return dup;
  }

  async resetCurriculumProgress(curriculumId: string) {
    if (!this.studioHost.graphDir) throw new Error('No workspace loaded');
    const cleared = await this.studioHost.client.resetCurriculumProgress(
      this.studioHost.graphDir,
      curriculumId
    );
    await this.loadHistory();
    runInAction(() => {
      this.lifecycleModal = null;
      const detail = `${cleared} manual checkmark${cleared === 1 ? '' : 's'} cleared`;
      this.studioHost.setStatusMessage(`Reset curriculum progress (${detail})`);
      this.studioHost.showToast('Reset curriculum progress', { detail, tone: 'success' });
    });
    return cleared;
  }

  async deleteCurriculum(curriculumId: string) {
    if (!this.studioHost.graphDir) throw new Error('No workspace loaded');
    const res = await this.studioHost.client.deleteCurriculum(this.studioHost.graphDir, curriculumId);
    await this.loadHistory();
    const wasSelected = this.selectedCurriculumId === curriculumId;
    await this.refreshInPlace(undefined, wasSelected);
    runInAction(() => {
      this.lifecycleModal = null;
      const detail =
        res.cleared_checks > 0
          ? `Removed ${res.cleared_checks} saved checkmark${res.cleared_checks === 1 ? '' : 's'}`
          : undefined;
      this.studioHost.setStatusMessage(`Deleted curriculum "${curriculumId}"`);
      this.studioHost.showToast(`Deleted "${curriculumId}"`, { detail, tone: 'success' });
    });
    this.studioHost.onCurriculumsMutated();
    return res;
  }

  async loadCurriculums(autoSelectFirst = false) {
    this.clearEditState();
    this.lifecycleModal = null;
    this.showNewCurriculumModal = false;
    if (!this.studioHost.graphDir) {
      this.setSummaries([]);
      this.curriculumsError = '';
      this.selectedCurriculumId = '';
      this.selectedUnitId = '';
      return;
    }
    try {
      this.curriculumsError = '';
      const list = await this.studioHost.client.listCurriculums(this.studioHost.graphDir);
      await this.loadHistory();
      runInAction(() => {
        this.setSummaries(list);
        this.studioHost.curriculumSidebarOpen = !this.studioHost.isCompactViewport;
        this.studioHost.curriculumInspectorOpen = !this.studioHost.isCompactViewport;
      });
      if (list.length === 0) {
        this.selectedCurriculumId = '';
        this.selectedUnitId = '';
        return;
      }
      const stillExists = list.some((c) => c.id === this.selectedCurriculumId);
      if (stillExists) {
        await this.selectCurriculum(this.selectedCurriculumId, { skipUrlSync: true });
      } else if (autoSelectFirst || this.studioHost.workspaceMode === 'curriculums') {
        await this.selectCurriculum(list[0].id, { skipUrlSync: true });
      }
    } catch (err: any) {
      this.setSummaries([]);
      this.curriculumsError = errorText(err);
      this.selectedUnitId = '';
    }
  }

  async refreshInPlace(preferredId?: string, forceClearEdit = false) {
    if (!this.studioHost.graphDir) return;
    try {
      this.curriculumsError = '';
      const list = await this.studioHost.client.listCurriculums(this.studioHost.graphDir);
      this.setSummaries(list);
      if (list.length === 0) {
        this.clearEditState();
        this.selectedCurriculumId = '';
        this.selectedUnitId = '';
        return;
      }
      const candidate = preferredId || this.selectedCurriculumId;
      const targetId = list.some((c) => c.id === candidate) ? candidate : list[0].id;
      const trackChanged = forceClearEdit || targetId !== this.selectedCurriculumId;
      if (trackChanged) {
        this.clearEditState();
      }
      await super.selectCurriculum(targetId, { skipUrlSync: true });
      if (!trackChanged && this.selectedCurriculum) {
        this.handleDiskVersion(this.selectedCurriculum);
      }
    } catch (err: any) {
      this.curriculumsError = errorText(err);
    }
  }

  async reloadCurriculums() {
    await this.refreshInPlace();
    if (!this.curriculumsError) {
      this.studioHost.setStatusMessage(
        `Loaded ${this.curriculums.length} curriculum${this.curriculums.length === 1 ? '' : 's'}`
      );
    } else {
      this.studioHost.setStatusMessage(`Curriculum load error: ${this.curriculumsError}`);
    }
  }

  override async selectCurriculum(
    curriculumId: string,
    opts?: { unitId?: string; skipUrlSync?: boolean; force?: boolean }
  ) {
    if (!curriculumId) return;
    if (!opts?.force && curriculumId !== this.selectedCurriculumId && this.isDraftDirty) {
      await this.runWithUnsavedGuard('switch curriculums', () =>
        this.selectCurriculum(curriculumId, { ...opts, force: true })
      );
      return;
    }
    if (curriculumId !== this.selectedCurriculumId) {
      this.clearEditState();
    }
    await super.selectCurriculum(curriculumId, opts);
  }

  openPlannedGuideCreation(guideID: string, folderPath: string) {
    this.studioHost.openNewGuideModal(folderPath, guideID);
  }
}
