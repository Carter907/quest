import { makeAutoObservable, runInAction } from 'mobx';
import {
  ConfirmClose,
  GetGuide,
  GetLearningPath,
  SaveGuide,
  SetHasUnsavedChanges
} from '../../wailsjs/go/main/App.js';
import { graph } from '../../wailsjs/go/models';
import {
  createGuideDraftSnapshot,
  formatGuideSaveIssuesToast,
  isGuideDraftDirty as computeGuideDraftDirty,
  normalizeLineEndings,
  serializeStructuredToRaw,
  type EditableSubGuide,
  type GuideDraftSnapshot
} from './guideEditorHelpers';
import type { ToastItem } from './layoutStore';
import type { GraphCenterView, RightTab, WorkspaceMode } from './types';

export interface GuideDraftState extends GuideDraftSnapshot {
  guideId: string;
  editing: boolean;
  splitPreview: boolean;
  loadedModifiedAt: number;
  baselineGuide: graph.GuideDetailDTO;
  externalConflict: boolean;
  externalDiskGuide: graph.GuideDetailDTO | null;
  saving: boolean;
  blockingIssues: graph.ValidationIssueDTO[];
  errorMessage: string;
}

export interface PendingUnsavedGuard {
  actionLabel: string;
  confirmLabel?: string;
  onContinue: () => Promise<void> | void;
}

export interface EditorStoreHost {
  readonly graphDir: string;
  readonly selectedGuide: graph.GuideDetailDTO | null;
  setWorkspaceMode(mode: WorkspaceMode): void;
  setGraphCenterView(view: GraphCenterView): void;
  openInspectorTab(): void;
  setStatusMessage(msg: string): void;
  showToast(
    message: string,
    options?: { detail?: string; tone?: ToastItem['tone']; durationMs?: number }
  ): void;
  applySelectedGuideDetail(detail: graph.GuideDetailDTO): void;
  onGuideSaved(payload: {
    savedGuide: graph.GuideDetailDTO;
    learningPath: string[];
    result: graph.GraphMutationResultDTO;
  }): Promise<void>;
}

export class EditorStore {
  private readonly host: EditorStoreHost;
  private activeSave: Promise<boolean> | null = null;

  guideDraft: GuideDraftState | null = null;
  pendingUnsavedGuard: PendingUnsavedGuard | null = null;

  constructor(host: EditorStoreHost) {
    this.host = host;
    makeAutoObservable<EditorStore, 'host' | 'activeSave'>(
      this,
      { host: false, activeSave: false },
      { autoBind: true }
    );
  }

  get isGuideEditing(): boolean {
    return Boolean(
      this.guideDraft?.editing &&
        this.host.selectedGuide &&
        this.guideDraft.guideId === this.host.selectedGuide.id
    );
  }

  get isGuideDraftDirty(): boolean {
    if (!this.isGuideEditing || !this.guideDraft) return false;
    return computeGuideDraftDirty(this.guideDraft, this.guideDraft.baselineGuide);
  }

  clearDraft() {
    this.guideDraft = null;
  }

  private buildDraftFromDetail(
    detail: graph.GuideDetailDTO,
    opts: { splitPreview: boolean; rawMode: boolean }
  ): GuideDraftState {
    const snap = createGuideDraftSnapshot(detail);
    return {
      ...snap,
      guideId: detail.id,
      editing: true,
      splitPreview: opts.splitPreview,
      rawMode: opts.rawMode,
      loadedModifiedAt: detail.modified_at || 0,
      baselineGuide: detail,
      externalConflict: false,
      externalDiskGuide: null,
      saving: false,
      blockingIssues: [],
      errorMessage: ''
    };
  }

  startEditingGuide(options?: { rawMode?: boolean; splitPreview?: boolean }) {
    const detail = this.host.selectedGuide;
    if (!detail) return;
    this.host.setWorkspaceMode('graph');
    this.host.setGraphCenterView('reader');
    const hasParseError = Boolean(detail.parse_error && detail.parse_error.trim() !== '');
    const rawMode = hasParseError ? true : (options?.rawMode ?? false);
    this.guideDraft = this.buildDraftFromDetail(detail, {
      rawMode,
      splitPreview: rawMode ? false : (options?.splitPreview ?? false)
    });
  }

  initializeGuideFrontmatter() {
    const detail = this.host.selectedGuide;
    if (!detail) return;
    if (detail.parse_error) {
      this.startEditingGuide({ rawMode: true });
      return;
    }
    this.startEditingGuide({ rawMode: false, splitPreview: false });
    this.host.openInspectorTab();
  }

  exitGuideEditMode(force = false) {
    if (!this.guideDraft) return;
    if (!force && this.isGuideDraftDirty) {
      this.runWithUnsavedGuard('exit Edit mode', () => {
        this.guideDraft = null;
      });
      return;
    }
    this.guideDraft = null;
  }

  runWithUnsavedGuard(
    actionLabel: string,
    onContinue: () => Promise<void> | void,
    confirmLabel?: string
  ) {
    if (!this.isGuideDraftDirty) {
      void onContinue();
      return;
    }
    this.pendingUnsavedGuard = { actionLabel, confirmLabel, onContinue };
  }

  syncUnsavedChangesToHost(dirty: boolean) {
    if (typeof window !== 'undefined' && (window as any).go?.main?.App?.SetHasUnsavedChanges) {
      void SetHasUnsavedChanges(dirty).catch(() => {
        // Ignore when running outside the Wails desktop host.
      });
    }
  }

  handleWindowCloseRequested() {
    this.runWithUnsavedGuard(
      'close Quest Studio',
      async () => {
        if (typeof window !== 'undefined' && (window as any).go?.main?.App?.ConfirmClose) {
          await ConfirmClose();
        }
      },
      'Save & Quit'
    );
  }

  async resolveUnsavedGuard(choice: 'cancel' | 'discard' | 'save') {
    const pending = this.pendingUnsavedGuard;
    if (!pending) return;

    if (choice === 'cancel') {
      this.pendingUnsavedGuard = null;
      return;
    }

    if (choice === 'discard') {
      this.pendingUnsavedGuard = null;
      this.guideDraft = null;
      await pending.onContinue();
      return;
    }

    // choice === 'save'
    this.pendingUnsavedGuard = null;
    const ok = await this.saveGuideDraft();
    if (ok) {
      this.guideDraft = null;
      await pending.onContinue();
    }
  }

  private clearDraftErrors() {
    if (!this.guideDraft) return;
    if (this.guideDraft.blockingIssues.length > 0) {
      this.guideDraft.blockingIssues = [];
    }
    if (this.guideDraft.errorMessage) {
      this.guideDraft.errorMessage = '';
    }
  }

  clearGuideDraftErrors() {
    this.clearDraftErrors();
  }

  updateGuideDraftBody(body: string) {
    if (!this.guideDraft) return;
    this.guideDraft.body = body;
    this.clearDraftErrors();
  }

  updateGuideDraftRawContent(rawContent: string) {
    if (!this.guideDraft) return;
    this.guideDraft.rawContent = rawContent;
    this.clearDraftErrors();
  }

  updateGuideDraftScope(scope: string) {
    if (!this.guideDraft) return;
    this.guideDraft.scope = scope;
    this.clearDraftErrors();
  }

  addGuideDraftTag(tag: string) {
    if (!this.guideDraft) return;
    const trimmed = tag.trim();
    if (!trimmed || this.guideDraft.tags.includes(trimmed)) return;
    this.guideDraft.tags = [...this.guideDraft.tags, trimmed];
    this.clearDraftErrors();
  }

  removeGuideDraftTag(tag: string) {
    if (!this.guideDraft) return;
    this.guideDraft.tags = this.guideDraft.tags.filter((t) => t !== tag);
    this.clearDraftErrors();
  }

  addGuideDraftPrerequisite(prereqId: string) {
    if (!this.guideDraft) return;
    const trimmed = prereqId.trim();
    if (!trimmed || this.guideDraft.prerequisites.includes(trimmed)) return;
    this.guideDraft.prerequisites = [...this.guideDraft.prerequisites, trimmed];
    this.clearDraftErrors();
  }

  removeGuideDraftPrerequisite(prereqId: string) {
    if (!this.guideDraft) return;
    this.guideDraft.prerequisites = this.guideDraft.prerequisites.filter((p) => p !== prereqId);
    this.clearDraftErrors();
  }

  addGuideDraftSubGuide(sg: EditableSubGuide) {
    if (!this.guideDraft) return;
    this.guideDraft.sub_guides = [...this.guideDraft.sub_guides, { ...sg }];
    this.clearDraftErrors();
  }

  updateGuideDraftSubGuide(index: number, sg: EditableSubGuide) {
    if (!this.guideDraft || index < 0 || index >= this.guideDraft.sub_guides.length) return;
    this.guideDraft.sub_guides = this.guideDraft.sub_guides.map((item, i) =>
      i === index ? { ...sg } : item
    );
    this.clearDraftErrors();
  }

  removeGuideDraftSubGuide(index: number) {
    if (!this.guideDraft) return;
    this.guideDraft.sub_guides = this.guideDraft.sub_guides.filter((_, i) => i !== index);
    this.clearDraftErrors();
  }

  toggleGuideSplitPreview() {
    if (!this.guideDraft) return;
    this.guideDraft.splitPreview = !this.guideDraft.splitPreview;
  }

  toggleGuideRawMode() {
    if (!this.guideDraft) return;
    const draft = this.guideDraft;
    if (!draft.rawMode) {
      draft.rawContent = this.isGuideDraftDirty
        ? serializeStructuredToRaw(draft)
        : draft.baselineGuide.raw_content || serializeStructuredToRaw(draft);
      draft.rawMode = true;
      draft.splitPreview = false;
      this.clearDraftErrors();
      return;
    }

    if (draft.baselineGuide.parse_error) {
      this.host.setStatusMessage(
        'Fix YAML frontmatter syntax and save before switching to Structured Editor'
      );
      return;
    }

    if (this.isGuideDraftDirty) {
      this.runWithUnsavedGuard('switch back to structured mode', () => {
        if (this.host.selectedGuide) {
          this.startEditingGuide({ rawMode: false, splitPreview: false });
        }
      });
      return;
    }

    const fresh = createGuideDraftSnapshot(draft.baselineGuide);
    this.guideDraft = {
      ...draft,
      ...fresh,
      rawMode: false
    };
    this.clearDraftErrors();
  }

  syncCleanDraftIfMatching(updatedGuide: graph.GuideDetailDTO) {
    if (this.guideDraft && this.guideDraft.guideId === updatedGuide.id && !this.isGuideDraftDirty) {
      this.guideDraft = this.buildDraftFromDetail(updatedGuide, {
        splitPreview: this.guideDraft.splitPreview,
        rawMode: this.guideDraft.rawMode
      });
    }
  }

  /**
   * Handles an external disk change for the currently selected guide.
   * Returns `true` if the draft was dirty and flagged as a conflict (caller should not overwrite selectedGuide).
   */
  handleExternalDiskChange(diskGuide: graph.GuideDetailDTO): boolean {
    if (!this.isGuideEditing || !this.guideDraft) {
      return false;
    }
    const diskChanged =
      normalizeLineEndings(diskGuide.raw_content || '') !==
      normalizeLineEndings(this.guideDraft.baselineGuide.raw_content || '');

    if (this.isGuideDraftDirty) {
      if (diskChanged) {
        this.guideDraft.externalConflict = true;
        this.guideDraft.externalDiskGuide = diskGuide;
        this.host.setStatusMessage(`"${diskGuide.id}" was modified externally on disk`);
      }
      return true;
    }

    this.host.applySelectedGuideDetail(diskGuide);
    this.guideDraft = this.buildDraftFromDetail(diskGuide, {
      splitPreview: this.guideDraft.splitPreview,
      rawMode: this.guideDraft.rawMode
    });
    return true;
  }

  private buildSaveRequest(draft: GuideDraftState): graph.SaveGuideRequest {
    return graph.SaveGuideRequest.createFrom({
      id: draft.guideId,
      raw_mode: draft.rawMode,
      raw_content: draft.rawContent,
      scope: draft.scope,
      body: draft.body,
      prerequisites: draft.prerequisites,
      sub_guides: draft.sub_guides,
      tags: draft.tags
    });
  }

  /**
   * Saves the open draft. If a save is already running, waits for it and then saves again
   * only if edits remain.
   */
  async saveGuideDraft(): Promise<boolean> {
    if (this.activeSave) {
      const saved = await this.activeSave;
      return this.isGuideDraftDirty ? this.saveGuideDraft() : saved;
    }
    const save = this.writeGuideDraft();
    this.activeSave = save;
    try {
      return await save;
    } finally {
      if (this.activeSave === save) this.activeSave = null;
    }
  }

  private async writeGuideDraft(): Promise<boolean> {
    if (!this.host.graphDir || !this.guideDraft) return false;
    const draft = this.guideDraft;
    draft.saving = true;
    draft.blockingIssues = [];
    draft.errorMessage = '';

    try {
      const payload = this.buildSaveRequest(draft);
      const submitted = JSON.stringify(payload);
      const res = await SaveGuide(this.host.graphDir, payload);

      if (!res.saved) {
        const errs = (res.validation?.issues || []).filter((iss) => iss.severity === 'error');
        runInAction(() => {
          if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
            this.guideDraft.blockingIssues = errs;
            if (errs.length === 0) {
              this.guideDraft.errorMessage = 'Save blocked by validation errors.';
            }
          }
          this.host.setStatusMessage(
            `Save blocked (${errs.length || 1} validation error${errs.length === 1 ? '' : 's'})`
          );
        });
        return false;
      }

      const savedGuide = res.guide || (await GetGuide(this.host.graphDir, draft.guideId));
      const lp = await GetLearningPath(this.host.graphDir, draft.guideId);

      runInAction(() => {
        const current = this.guideDraft;
        if (current && current.guideId === draft.guideId) {
          if (JSON.stringify(this.buildSaveRequest(current)) === submitted) {
            this.guideDraft = this.buildDraftFromDetail(savedGuide, {
              splitPreview: current.splitPreview,
              rawMode: current.rawMode
            });
          } else {
            // Edited during the save, so keep the newer edits and compare them with what was saved.
            current.baselineGuide = savedGuide;
            current.loadedModifiedAt = savedGuide.modified_at || 0;
            current.externalConflict = false;
            current.externalDiskGuide = null;
          }
        }
        this.host.setStatusMessage(`Saved "${savedGuide.id}"`);
        const issueToast = formatGuideSaveIssuesToast('Saved', savedGuide.id, res.validation);
        if (issueToast) {
          this.host.showToast(issueToast.message, { detail: issueToast.detail, tone: 'warning' });
        }
      });

      await this.host.onGuideSaved({ savedGuide, learningPath: lp, result: res });
      return true;
    } catch (err: any) {
      runInAction(() => {
        if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
          this.guideDraft.errorMessage = String(err?.message || err || 'Failed to save guide');
        }
        this.host.setStatusMessage(`Save error: ${err}`);
      });
      return false;
    } finally {
      runInAction(() => {
        if (this.guideDraft && this.guideDraft.guideId === draft.guideId) {
          this.guideDraft.saving = false;
        }
      });
    }
  }

  async reloadGuideDraftFromDisk() {
    if (!this.host.graphDir || !this.guideDraft) return;
    const draft = this.guideDraft;
    try {
      const diskGuide =
        draft.externalDiskGuide || (await GetGuide(this.host.graphDir, draft.guideId));
      runInAction(() => {
        this.host.applySelectedGuideDetail(diskGuide);
        this.guideDraft = this.buildDraftFromDetail(diskGuide, {
          splitPreview: draft.splitPreview,
          rawMode: draft.rawMode
        });
        this.host.setStatusMessage(`Reloaded "${diskGuide.id}" from disk`);
      });
    } catch (err: any) {
      this.host.setStatusMessage(`Reload error: ${err}`);
    }
  }

  keepLocalGuideDraft() {
    if (!this.guideDraft) return;
    this.guideDraft.externalConflict = false;
    this.guideDraft.externalDiskGuide = null;
    this.host.setStatusMessage('Keeping local edits — press Ctrl+S to save');
  }
}

export type { RightTab };
