import { makeAutoObservable, runInAction } from 'mobx';
import {
  CreateCurriculum,
  DeleteCurriculum,
  DuplicateCurriculum,
  GetCurriculum,
  GetCurriculumCheckCount,
  ListCurriculums,
  MoveCurriculum,
  OpenExternalURL,
  OpenWorkspaceMaterial,
  RenameCurriculum,
  ResetCurriculumProgress,
  SaveCurriculum,
  SetCurriculumCheck
} from '../../wailsjs/go/main/App.js';
import { curriculum } from '../../wailsjs/go/models';
import type { CurriculumInspectorTab, WorkspaceMode } from './types';
import {
  createCurriculumDraft,
  createEmptyUnitDraft,
  draftToCurriculumInput,
  getCurriculumFolders,
  serializeCurriculumDraft,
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
  onProceed: () => void;
}

export interface CurriculumStoreHost {
  readonly graphDir: string;
  readonly isCompactViewport: boolean;
  readonly workspaceMode: WorkspaceMode;
  activeCurriculumTab: CurriculumInspectorTab;
  curriculumSidebarOpen: boolean;
  curriculumInspectorOpen: boolean;
  setWorkspaceMode(mode: WorkspaceMode): void;
  setStatusMessage(msg: string): void;
  showToast(
    message: string,
    opts?: { detail?: string; tone?: 'info' | 'success' | 'warning' | 'error' }
  ): void;
  selectGuide(id: string): Promise<void>;
  selectStandaloneQuiz(quizID: string): Promise<void>;
  openNewGuideModal(defaultFolder?: string, defaultId?: string): void;
}

export class CurriculumStore {
  private readonly host: CurriculumStoreHost;

  curriculums: curriculum.CurriculumSummaryDTO[] = [];
  curriculumsError: string = '';
  selectedCurriculumId: string = '';
  selectedCurriculum: curriculum.CurriculumDetailDTO | null = null;
  selectedCurriculumUnitId: string = '';

  // Inline structured editor state
  isEditing: boolean = false;
  draft: CurriculumDraft | null = null;
  draftBaseline: string = '';
  saving: boolean = false;
  saveError: string = '';

  // Modals & unsaved-changes guard
  showNewCurriculumModal: boolean = false;
  newCurriculumDefaultFolder: string = '';
  lifecycleModal: CurriculumLifecycleModalState | null = null;
  pendingUnsavedGuard: CurriculumUnsavedGuard | null = null;

  constructor(host: CurriculumStoreHost) {
    this.host = host;
    makeAutoObservable<CurriculumStore, 'host'>(this, { host: false }, { autoBind: true });
  }

  get isDraftDirty(): boolean {
    if (!this.isEditing || !this.draft) return false;
    return serializeCurriculumDraft(this.draft) !== this.draftBaseline;
  }

  get curriculumFolders(): string[] {
    return getCurriculumFolders(this.curriculums);
  }

  get selectedCurriculumUnit(): curriculum.CurriculumUnitDTO | null {
    const units = this.selectedCurriculum?.units || [];
    if (units.length === 0) return null;
    return units.find((u) => u.id === this.selectedCurriculumUnitId) || units[0];
  }

  get activeDraftUnit(): UnitDraft | null {
    const units = this.draft?.units || [];
    if (units.length === 0) return null;
    return units.find((u) => u.id === this.selectedCurriculumUnitId) || units[0];
  }

  private syncSelectedCurriculumUnit(
    detail: curriculum.CurriculumDetailDTO | null,
    forceDefault = false
  ) {
    if (!detail || detail.units.length === 0) {
      this.selectedCurriculumUnitId = '';
      if (!this.isEditing) {
        this.host.activeCurriculumTab = 'overview';
      }
      return;
    }
    if (!this.isEditing) {
      const hasResources =
        (detail.resources?.primary_spine?.length || 0) > 0 ||
        (detail.resources?.triage?.length || 0) > 0;
      const hasSignoff = (detail.signoff_checklist?.length || 0) > 0;
      if (this.host.activeCurriculumTab === 'resources' && !hasResources) {
        this.host.activeCurriculumTab = 'overview';
      }
      if (this.host.activeCurriculumTab === 'signoff' && !hasSignoff) {
        this.host.activeCurriculumTab = 'overview';
      }
    }
    if (!forceDefault && detail.units.some((u) => u.id === this.selectedCurriculumUnitId)) {
      return;
    }
    const firstIncomplete = detail.units.find(
      (u) => u.progress.total === 0 || u.progress.completed < u.progress.total
    );
    this.selectedCurriculumUnitId = firstIncomplete?.id || detail.units[0].id;
  }

  clearEditState() {
    this.isEditing = false;
    this.draft = null;
    this.draftBaseline = '';
    this.saving = false;
    this.saveError = '';
  }

  runWithUnsavedGuard(label: string, onProceed: () => void) {
    if (!this.isDraftDirty) {
      onProceed();
      return;
    }
    this.pendingUnsavedGuard = { label, onProceed };
  }

  cancelUnsavedGuard() {
    this.pendingUnsavedGuard = null;
  }

  discardAndProceedUnsavedGuard() {
    const guard = this.pendingUnsavedGuard;
    this.pendingUnsavedGuard = null;
    this.clearEditState();
    guard?.onProceed();
  }

  async saveAndProceedUnsavedGuard() {
    const guard = this.pendingUnsavedGuard;
    if (!guard) return;
    const saved = await this.saveDraft();
    if (!saved) return;
    this.pendingUnsavedGuard = null;
    guard.onProceed();
  }

  startEditing() {
    if (!this.selectedCurriculum) return;
    const nextDraft = createCurriculumDraft(this.selectedCurriculum);
    this.draft = nextDraft;
    this.draftBaseline = serializeCurriculumDraft(nextDraft);
    this.isEditing = true;
    this.saveError = '';
    if (nextDraft.units.length > 0 && !nextDraft.units.some((u) => u.id === this.selectedCurriculumUnitId)) {
      this.selectedCurriculumUnitId = nextDraft.units[0].id;
    }
  }

  exitEditMode(force = false) {
    if (!this.isEditing) return;
    if (force || !this.isDraftDirty) {
      this.clearEditState();
      if (this.selectedCurriculum) {
        this.syncSelectedCurriculumUnit(this.selectedCurriculum, false);
      }
      return;
    }
    this.runWithUnsavedGuard('exit edit mode', () => {
      this.clearEditState();
      if (this.selectedCurriculum) {
        this.syncSelectedCurriculumUnit(this.selectedCurriculum, false);
      }
    });
  }

  discardDraft() {
    if (!this.selectedCurriculum) {
      this.clearEditState();
      return;
    }
    const fresh = createCurriculumDraft(this.selectedCurriculum);
    this.draft = fresh;
    this.draftBaseline = serializeCurriculumDraft(fresh);
    this.saveError = '';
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
    this.selectedCurriculumUnitId = unit.id;
    if (this.saveError) this.saveError = '';
  }

  removeUnit(unitId: string) {
    if (!this.draft) return;
    const idx = this.draft.units.findIndex((u) => u.id === unitId);
    if (idx === -1) return;
    this.draft.units.splice(idx, 1);
    if (this.selectedCurriculumUnitId === unitId) {
      const fallback = this.draft.units[Math.min(idx, this.draft.units.length - 1)];
      this.selectedCurriculumUnitId = fallback?.id || '';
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

  async saveDraft(): Promise<boolean> {
    if (!this.host.graphDir || !this.draft || !this.selectedCurriculumId) return false;
    const errors = validateCurriculumDraft(this.draft);
    if (errors.length > 0) {
      this.saveError = errors[0];
      return false;
    }

    this.saving = true;
    this.saveError = '';
    try {
      const payload = draftToCurriculumInput(this.draft);
      const updated = await SaveCurriculum(this.host.graphDir, this.selectedCurriculumId, payload);
      const list = await ListCurriculums(this.host.graphDir);
      runInAction(() => {
        this.curriculums = list;
        this.selectedCurriculum = updated;
        const fresh = createCurriculumDraft(updated);
        this.draft = fresh;
        this.draftBaseline = serializeCurriculumDraft(fresh);
        this.saving = false;
        this.host.setStatusMessage(`Saved curriculum "${updated.title}"`);
        this.host.showToast(`Saved "${updated.title}"`, { tone: 'success' });
      });
      return true;
    } catch (err: any) {
      runInAction(() => {
        this.saving = false;
        this.saveError = String(err?.message || err || 'Failed to save curriculum');
      });
      return false;
    }
  }

  // --- Modal Controls ---

  openNewCurriculumModal(defaultFolder = '') {
    this.runWithUnsavedGuard('create a new curriculum', () => {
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

    this.runWithUnsavedGuard(actionLabel, () => {
      this.lifecycleModal = { kind, curriculumId };
    });
  }

  closeLifecycleModal() {
    this.lifecycleModal = null;
  }

  async getCheckCount(curriculumId: string): Promise<number> {
    if (!this.host.graphDir || !curriculumId) return 0;
    try {
      return await GetCurriculumCheckCount(this.host.graphDir, curriculumId);
    } catch {
      return 0;
    }
  }

  // --- Lifecycle Mutations ---

  async createCurriculum(
    folderPath: string,
    input: curriculum.CurriculumInputDTO
  ): Promise<curriculum.CurriculumDetailDTO> {
    if (!this.host.graphDir) throw new Error('No workspace loaded');
    const req = curriculum.CreateCurriculumRequest.createFrom({
      folder_path: folderPath,
      curriculum: input
    });
    const created = await CreateCurriculum(this.host.graphDir, req);
    const list = await ListCurriculums(this.host.graphDir);
    runInAction(() => {
      this.curriculums = list;
      this.curriculumsError = '';
      this.showNewCurriculumModal = false;
      this.selectedCurriculumId = created.id;
      this.selectedCurriculum = created;
      this.selectedCurriculumUnitId = created.units[0]?.id || '';
      this.host.setWorkspaceMode('curriculums');
      this.startEditing();
      this.host.setStatusMessage(`Created curriculum "${created.title}"`);
      this.host.showToast(`Created "${created.title}"`, { tone: 'success' });
    });
    return created;
  }

  async renameCurriculum(oldId: string, newId: string) {
    if (!this.host.graphDir) throw new Error('No workspace loaded');
    const res = await RenameCurriculum(this.host.graphDir, oldId, newId);
    const list = await ListCurriculums(this.host.graphDir);
    const wasSelected = this.selectedCurriculumId === oldId;
    const refreshed = wasSelected ? await GetCurriculum(this.host.graphDir, res.new_id) : null;

    runInAction(() => {
      this.curriculums = list;
      this.lifecycleModal = null;
      if (wasSelected && refreshed) {
        this.clearEditState();
        this.selectedCurriculumId = res.new_id;
        this.selectedCurriculum = refreshed;
        this.syncSelectedCurriculumUnit(refreshed, false);
      }
      const detail =
        res.migrated_checks > 0
          ? `Migrated ${res.migrated_checks} saved progress checkmark${res.migrated_checks === 1 ? '' : 's'}`
          : undefined;
      this.host.setStatusMessage(`Renamed curriculum "${oldId}" → "${res.new_id}"`);
      this.host.showToast(`Renamed "${oldId}" → "${res.new_id}"`, { detail, tone: 'success' });
    });
    return res;
  }

  async moveCurriculum(curriculumId: string, targetFolder: string) {
    if (!this.host.graphDir) throw new Error('No workspace loaded');
    const moved = await MoveCurriculum(this.host.graphDir, curriculumId, targetFolder);
    const list = await ListCurriculums(this.host.graphDir);
    runInAction(() => {
      this.curriculums = list;
      this.lifecycleModal = null;
      if (this.selectedCurriculumId === curriculumId) {
        this.selectedCurriculum = moved;
      }
      const dest = targetFolder ? `curriculums/${targetFolder}/` : 'curriculums/';
      this.host.setStatusMessage(`Moved "${moved.title}" to ${dest}`);
      this.host.showToast(`Moved "${moved.title}"`, { detail: dest, tone: 'success' });
    });
    return moved;
  }

  async duplicateCurriculum(
    sourceId: string,
    newId: string,
    newTitle: string,
    targetFolder: string
  ) {
    if (!this.host.graphDir) throw new Error('No workspace loaded');
    const dup = await DuplicateCurriculum(
      this.host.graphDir,
      sourceId,
      newId,
      newTitle,
      targetFolder
    );
    const list = await ListCurriculums(this.host.graphDir);
    runInAction(() => {
      this.curriculums = list;
      this.lifecycleModal = null;
      this.clearEditState();
      this.selectedCurriculumId = dup.id;
      this.selectedCurriculum = dup;
      this.syncSelectedCurriculumUnit(dup, true);
      this.host.setStatusMessage(`Duplicated curriculum as "${dup.title}"`);
      this.host.showToast(`Duplicated as "${dup.title}"`, { tone: 'success' });
    });
    return dup;
  }

  async resetCurriculumProgress(curriculumId: string) {
    if (!this.host.graphDir) throw new Error('No workspace loaded');
    const cleared = await ResetCurriculumProgress(this.host.graphDir, curriculumId);
    await this.refreshInPlace();
    runInAction(() => {
      this.lifecycleModal = null;
      const detail = `${cleared} manual checkmark${cleared === 1 ? '' : 's'} cleared`;
      this.host.setStatusMessage(`Reset curriculum progress (${detail})`);
      this.host.showToast('Reset curriculum progress', { detail, tone: 'success' });
    });
    return cleared;
  }

  async deleteCurriculum(curriculumId: string) {
    if (!this.host.graphDir) throw new Error('No workspace loaded');
    const res = await DeleteCurriculum(this.host.graphDir, curriculumId);
    const list = await ListCurriculums(this.host.graphDir);
    const wasSelected = this.selectedCurriculumId === curriculumId;

    let nextDetail: curriculum.CurriculumDetailDTO | null = null;
    let nextId = this.selectedCurriculumId;
    if (wasSelected) {
      if (list.length > 0) {
        nextId = list[0].id;
        nextDetail = await GetCurriculum(this.host.graphDir, nextId);
      } else {
        nextId = '';
      }
    }

    runInAction(() => {
      this.curriculums = list;
      this.lifecycleModal = null;
      if (wasSelected) {
        this.clearEditState();
        this.selectedCurriculumId = nextId;
        this.selectedCurriculum = nextDetail;
        this.syncSelectedCurriculumUnit(nextDetail, true);
      }
      const detail =
        res.cleared_checks > 0
          ? `Removed ${res.cleared_checks} saved checkmark${res.cleared_checks === 1 ? '' : 's'}`
          : undefined;
      this.host.setStatusMessage(`Deleted curriculum "${curriculumId}"`);
      this.host.showToast(`Deleted "${curriculumId}"`, { detail, tone: 'success' });
    });
    return res;
  }

  // --- Navigation & Loading ---

  selectCurriculumUnit(unitId: string) {
    if (!unitId) return;
    this.selectedCurriculumUnitId = unitId;
    if (this.host.isCompactViewport) {
      this.host.curriculumSidebarOpen = false;
    }
  }

  jumpToNextIncompleteUnit() {
    const units = this.selectedCurriculum?.units || [];
    if (units.length === 0) return;
    const firstIncomplete = units.find(
      (u) => u.progress.total === 0 || u.progress.completed < u.progress.total
    );
    this.selectedCurriculumUnitId = firstIncomplete?.id || units[0].id;
    if (this.host.isCompactViewport) {
      this.host.curriculumInspectorOpen = false;
      this.host.curriculumSidebarOpen = false;
    }
  }

  async loadCurriculums(autoSelectFirst = false) {
    this.clearEditState();
    this.lifecycleModal = null;
    this.showNewCurriculumModal = false;
    if (!this.host.graphDir) {
      this.curriculums = [];
      this.curriculumsError = '';
      this.selectedCurriculumId = '';
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
      return;
    }
    try {
      this.curriculumsError = '';
      this.curriculums = await ListCurriculums(this.host.graphDir);
      this.host.curriculumSidebarOpen = !this.host.isCompactViewport;
      this.host.curriculumInspectorOpen = !this.host.isCompactViewport;
      if (this.curriculums.length === 0) {
        this.selectedCurriculumId = '';
        this.selectedCurriculum = null;
        this.selectedCurriculumUnitId = '';
        return;
      }
      const stillExists = this.curriculums.some((c) => c.id === this.selectedCurriculumId);
      if (stillExists) {
        await this.selectCurriculum(this.selectedCurriculumId, true);
      } else if (autoSelectFirst || this.host.workspaceMode === 'curriculums') {
        await this.selectCurriculum(this.curriculums[0].id, true);
      }
    } catch (err: any) {
      this.curriculums = [];
      this.curriculumsError = `${err}`;
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
    }
  }

  async refreshInPlace() {
    if (!this.host.graphDir) return;
    try {
      this.curriculumsError = '';
      const list = await ListCurriculums(this.host.graphDir);
      this.curriculums = list;
      if (list.length === 0) {
        this.clearEditState();
        this.selectedCurriculumId = '';
        this.selectedCurriculum = null;
        this.selectedCurriculumUnitId = '';
        return;
      }
      const stillExists = list.some((c) => c.id === this.selectedCurriculumId);
      const targetId = stillExists ? this.selectedCurriculumId : list[0].id;
      const trackChanged = targetId !== this.selectedCurriculumId;
      this.selectedCurriculumId = targetId;
      this.selectedCurriculum = await GetCurriculum(this.host.graphDir, targetId);
      if (trackChanged) {
        this.clearEditState();
      } else if (this.isEditing && !this.isDraftDirty && this.selectedCurriculum) {
        const fresh = createCurriculumDraft(this.selectedCurriculum);
        this.draft = fresh;
        this.draftBaseline = serializeCurriculumDraft(fresh);
      }
      this.syncSelectedCurriculumUnit(this.selectedCurriculum, trackChanged);
    } catch (err: any) {
      this.curriculumsError = `${err}`;
    }
  }

  async reloadCurriculums() {
    await this.refreshInPlace();
    if (!this.curriculumsError) {
      this.host.setStatusMessage(
        `Loaded ${this.curriculums.length} curriculum${this.curriculums.length === 1 ? '' : 's'}`
      );
    } else {
      this.host.setStatusMessage(`Curriculum load error: ${this.curriculumsError}`);
    }
  }

  async selectCurriculum(curriculumID: string, force = false) {
    if (!this.host.graphDir || !curriculumID) return;
    if (!force && curriculumID !== this.selectedCurriculumId && this.isDraftDirty) {
      this.runWithUnsavedGuard('switch curriculums', () => {
        void this.selectCurriculum(curriculumID, true);
      });
      return;
    }
    const trackChanged = this.selectedCurriculumId !== curriculumID;
    if (trackChanged) {
      this.clearEditState();
    }
    try {
      this.curriculumsError = '';
      this.selectedCurriculumId = curriculumID;
      this.selectedCurriculum = await GetCurriculum(this.host.graphDir, curriculumID);
      this.syncSelectedCurriculumUnit(this.selectedCurriculum, trackChanged);
    } catch (err: any) {
      this.selectedCurriculum = null;
      this.selectedCurriculumUnitId = '';
      this.curriculumsError = `${err}`;
      this.host.setStatusMessage(`Failed to load curriculum: ${err}`);
    }
  }

  async toggleCurriculumCheck(checkKey: string, completed: boolean) {
    if (!this.host.graphDir || !checkKey) return;
    try {
      await SetCurriculumCheck(this.host.graphDir, checkKey, completed);
      await this.refreshInPlace();
    } catch (err: any) {
      this.host.setStatusMessage(`Curriculum check error: ${err}`);
    }
  }

  async openCurriculumGuide(guideID: string) {
    if (!guideID) return;
    this.host.setWorkspaceMode('graph');
    await this.host.selectGuide(guideID);
  }

  openPlannedGuideCreation(guideID: string, folderPath: string) {
    this.host.openNewGuideModal(folderPath, guideID);
  }

  async openCurriculumQuiz(quizID: string) {
    if (!quizID) return;
    this.host.setWorkspaceMode('quizzes');
    await this.host.selectStandaloneQuiz(quizID);
  }

  async openCurriculumMaterial(relPath: string) {
    if (!this.host.graphDir || !relPath) return;
    try {
      await OpenWorkspaceMaterial(this.host.graphDir, relPath);
      this.host.setStatusMessage(`Opened ${relPath}`);
    } catch (err: any) {
      this.host.setStatusMessage(`Failed to open material: ${err}`);
    }
  }

  async openExternalLink(rawURL: string) {
    if (!rawURL) return;
    try {
      await OpenExternalURL(rawURL);
    } catch {
      if (typeof window !== 'undefined') {
        window.open(rawURL, '_blank', 'noopener,noreferrer');
      }
    }
  }
}
