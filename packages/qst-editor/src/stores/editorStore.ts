import { makeAutoObservable, runInAction } from 'mobx';
import type { graph } from '../models';
import { ChangedError, errorText, type StudioClient } from '../studioClient';
import {
  createGuideDraftSnapshot,
  formatGuideSaveIssuesToast,
  isGuideDraftDirty as computeGuideDraftDirty,
  isSameSavedBody,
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
  /** The guide as it was when editing started, or when it was last reloaded from disk. */
  originalGuide: graph.GuideDetailDTO;
  externalConflict: boolean;
  externalDiskGuide: graph.GuideDetailDTO | null;
  saving: boolean;
  blockingIssues: graph.ValidationIssueDTO[];
  errorMessage: string;
}

export interface PendingUnsavedGuard {
  actionLabel: string;
  reason: 'save-failed' | 'disk-conflict';
  message: string;
  onContinue: () => Promise<void> | void;
}

export interface EditorStoreHost {
  readonly client: StudioClient;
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

function hasSameFileContent(a: graph.GuideDetailDTO, b: graph.GuideDetailDTO): boolean {
  return normalizeLineEndings(a.raw_content || '') === normalizeLineEndings(b.raw_content || '');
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

  get canRevertGuideDraft(): boolean {
    if (!this.isGuideEditing || !this.guideDraft || this.guideDraft.externalConflict) return false;
    const { baselineGuide, originalGuide } = this.guideDraft;
    return this.isGuideDraftDirty || !hasSameFileContent(baselineGuide, originalGuide);
  }

  clearDraft() {
    this.guideDraft = null;
  }

  private buildDraftFromDetail(
    detail: graph.GuideDetailDTO,
    opts: { splitPreview: boolean; rawMode: boolean; originalGuide?: graph.GuideDetailDTO }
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
      originalGuide: opts.originalGuide ?? detail,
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
      void this.runWithUnsavedGuard('exit Edit mode', () => {
        this.guideDraft = null;
      });
      return;
    }
    this.guideDraft = null;
  }

  /**
   * Saves any edits, then continues. Asks what to do only if continuing would lose edits.
   */
  async runWithUnsavedGuard(actionLabel: string, onContinue: () => Promise<void> | void) {
    if ((this.isGuideDraftDirty || this.activeSave) && !(await this.flushGuideDraft())) {
      this.promptUnsavedChanges(actionLabel, onContinue);
      return;
    }
    await onContinue();
  }

  private promptUnsavedChanges(actionLabel: string, onContinue: () => Promise<void> | void) {
    this.pendingUnsavedGuard = {
      actionLabel,
      onContinue,
      reason: this.guideDraft?.externalConflict ? 'disk-conflict' : 'save-failed',
      message:
        this.guideDraft?.errorMessage || this.guideDraft?.blockingIssues[0]?.message || ''
    };
  }

  /** Saves until no edits remain. Returns false if some edits couldn't be saved. */
  async flushGuideDraft(): Promise<boolean> {
    while (this.isGuideDraftDirty || this.activeSave) {
      if (this.guideDraft?.externalConflict) return false;
      const saved = await this.saveGuideDraft({ automatic: true });
      if (!saved) return !this.isGuideDraftDirty;
    }
    return true;
  }

  /** Saves after focus leaves the editor, unless the user has to make a choice first. */
  autoSaveGuideDraft() {
    if (!this.isGuideDraftDirty || this.guideDraft?.externalConflict || this.pendingUnsavedGuard) {
      return;
    }
    if (this.activeSave) {
      // Pick up edits made during that save, but don't retry right away if it failed.
      void this.activeSave.then((saved) => {
        if (saved) this.autoSaveGuideDraft();
      });
      return;
    }
    void this.saveGuideDraft({ automatic: true });
  }

  syncUnsavedChangesToHost(dirty: boolean) {
    void this.host.client.setHasUnsavedChanges(dirty).catch(() => {
      // The host only uses this to warn before closing, so editing can go on without it.
    });
  }

  handleWindowCloseRequested() {
    void this.runWithUnsavedGuard('close Quest Studio', () => this.host.client.confirmClose());
  }

  async resolveUnsavedGuard(choice: 'cancel' | 'discard' | 'save') {
    const pending = this.pendingUnsavedGuard;
    if (!pending) return;

    if (choice === 'cancel') {
      this.pendingUnsavedGuard = null;
      return;
    }

    if (choice === 'discard') {
      const diskGuide = this.guideDraft?.externalDiskGuide;
      this.pendingUnsavedGuard = null;
      this.guideDraft = null;
      if (diskGuide) this.host.applySelectedGuideDetail(diskGuide);
      await pending.onContinue();
      return;
    }

    // choice === 'save'
    this.pendingUnsavedGuard = null;
    if (pending.reason === 'disk-conflict') this.keepLocalGuideDraft();
    const ok = await this.saveGuideDraft();
    if (ok) {
      await pending.onContinue();
    } else {
      this.promptUnsavedChanges(pending.actionLabel, pending.onContinue);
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

    void this.runWithUnsavedGuard('switch back to structured mode', () => {
      const saved = this.guideDraft;
      if (!saved) {
        this.startEditingGuide({ rawMode: false, splitPreview: false });
        return;
      }
      if (saved.baselineGuide.parse_error) {
        this.host.setStatusMessage(
          'Fix YAML frontmatter syntax before switching to Structured Editor'
        );
        return;
      }
      this.guideDraft = { ...saved, ...createGuideDraftSnapshot(saved.baselineGuide) };
      this.clearDraftErrors();
    });
  }

  syncCleanDraftIfMatching(updatedGuide: graph.GuideDetailDTO) {
    if (this.guideDraft && this.guideDraft.guideId === updatedGuide.id && !this.isGuideDraftDirty) {
      this.guideDraft = this.buildDraftFromDetail(updatedGuide, {
        splitPreview: this.guideDraft.splitPreview,
        rawMode: this.guideDraft.rawMode,
        originalGuide: this.guideDraft.originalGuide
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
    const diskChanged = !hasSameFileContent(diskGuide, this.guideDraft.baselineGuide);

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
      rawMode: this.guideDraft.rawMode,
      originalGuide: diskChanged ? diskGuide : this.guideDraft.originalGuide
    });
    return true;
  }

  private buildSaveRequest(draft: GuideDraftState): Omit<graph.SaveGuideRequest, 'base_revision'> {
    return {
      id: draft.guideId,
      raw_mode: draft.rawMode,
      raw_content: draft.rawContent,
      scope: draft.scope,
      body: draft.body,
      prerequisites: draft.prerequisites,
      sub_guides: draft.sub_guides,
      tags: draft.tags
    };
  }

  /**
   * Saves the open draft. If a save is already running, waits for it and then saves again
   * only if edits remain. Automatic saves show no pop-ups. No save replaces an outside change.
   */
  async saveGuideDraft(options?: { automatic?: boolean }): Promise<boolean> {
    if (this.activeSave) {
      const saved = await this.activeSave;
      return this.isGuideDraftDirty ? this.saveGuideDraft(options) : saved;
    }
    return this.trackSave(this.writeGuideDraft({ automatic: options?.automatic }));
  }

  /** Restores and saves the guide as it was when editing started. */
  async revertGuideDraft(): Promise<boolean> {
    while (this.activeSave) await this.activeSave;
    if (!this.canRevertGuideDraft) return false;
    return this.trackSave(this.writeGuideDraft({ revert: true }));
  }

  private async trackSave(save: Promise<boolean>): Promise<boolean> {
    this.activeSave = save;
    try {
      return await save;
    } finally {
      if (this.activeSave === save) this.activeSave = null;
    }
  }

  /** Checks the file itself, because the watcher reports outside changes late or not at all. */
  private async changedOnDisk(graphDir: string, draft: GuideDraftState): Promise<boolean> {
    const diskGuide = await this.host.client.getGuide(graphDir, draft.guideId);
    if (this.guideDraft?.guideId !== draft.guideId) return false;
    if (hasSameFileContent(diskGuide, this.guideDraft.baselineGuide)) {
      // The line endings may have changed, which gives the file a new revision.
      this.guideDraft.baselineGuide = {
        ...this.guideDraft.baselineGuide,
        revision: diskGuide.revision
      };
      return false;
    }
    this.handleExternalDiskChange(diskGuide);
    return true;
  }

  /** Sends the draft to be saved. Returns null if it was refused because of an outside change. */
  private async sendGuideDraft(
    graphDir: string,
    draft: GuideDraftState,
    payload: Omit<graph.SaveGuideRequest, 'base_revision'>
  ): Promise<graph.GraphMutationResultDTO | null> {
    const send = () =>
      this.host.client.saveGuide(graphDir, {
        ...payload,
        base_revision: draft.baselineGuide.revision
      });
    try {
      return await send();
    } catch (err) {
      if (!(err instanceof ChangedError)) throw err;
      return (await this.changedOnDisk(graphDir, draft)) ? null : await send();
    }
  }

  private async writeGuideDraft(options: {
    automatic?: boolean;
    revert?: boolean;
  }): Promise<boolean> {
    const graphDir = this.host.graphDir;
    if (!graphDir || !this.guideDraft) return false;
    const draft = this.guideDraft;
    draft.saving = true;
    draft.blockingIssues = [];
    draft.errorMessage = '';

    try {
      if (options.revert) {
        // Check first, because reverting replaces the edits that a conflict would have to keep.
        if (await this.changedOnDisk(graphDir, draft)) return false;
        runInAction(() => {
          const { rawMode, originalGuide } = draft;
          Object.assign(draft, createGuideDraftSnapshot(originalGuide), { rawMode });
        });
      }
      const payload = this.buildSaveRequest(draft);
      const submitted = JSON.stringify(payload);
      if (options.revert) {
        // Write the original file as it was, rather than rebuilding its frontmatter.
        payload.raw_mode = true;
        payload.raw_content = draft.originalGuide.raw_content || '';
      }
      const res = await this.sendGuideDraft(graphDir, draft, payload);
      if (!res) return false;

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

      const savedGuide = res.guide || (await this.host.client.getGuide(graphDir, draft.guideId));
      const lp = await this.host.client.getLearningPath(graphDir, draft.guideId);
      if (this.host.graphDir !== graphDir) return true;

      runInAction(() => {
        const current = this.guideDraft;
        if (current && current.guideId === draft.guideId) {
          if (JSON.stringify(this.buildSaveRequest(current)) === submitted) {
            this.guideDraft = this.buildDraftFromDetail(savedGuide, {
              splitPreview: current.splitPreview,
              rawMode: current.rawMode,
              originalGuide: current.originalGuide
            });
            // Keep a final newline that saving drops, or it would vanish under the cursor.
            if (isSameSavedBody(current.body, savedGuide.body)) this.guideDraft.body = current.body;
          } else {
            // Edited during the save, so keep the newer edits and compare them with what was saved.
            current.baselineGuide = savedGuide;
            current.loadedModifiedAt = savedGuide.modified_at || 0;
            current.externalConflict = false;
            current.externalDiskGuide = null;
          }
        }
        this.host.setStatusMessage(
          options.revert ? `Reverted "${savedGuide.id}"` : `Saved "${savedGuide.id}"`
        );
        if (options.automatic) return;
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
        this.host.setStatusMessage(`Save error: ${errorText(err)}`);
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
        draft.externalDiskGuide || (await this.host.client.getGuide(this.host.graphDir, draft.guideId));
      runInAction(() => {
        this.host.applySelectedGuideDetail(diskGuide);
        this.guideDraft = this.buildDraftFromDetail(diskGuide, {
          splitPreview: draft.splitPreview,
          rawMode: draft.rawMode
        });
        this.host.setStatusMessage(`Reloaded "${diskGuide.id}" from disk`);
      });
    } catch (err: any) {
      this.host.setStatusMessage(`Reload error: ${errorText(err)}`);
    }
  }

  keepLocalGuideDraft() {
    if (!this.guideDraft) return;
    const diskGuide = this.guideDraft.externalDiskGuide;
    if (diskGuide) {
      this.guideDraft.baselineGuide = diskGuide;
      this.guideDraft.originalGuide = diskGuide;
    }
    this.guideDraft.externalConflict = false;
    this.guideDraft.externalDiskGuide = null;
    this.host.setStatusMessage('Keeping local edits');
  }
}

export type { RightTab };
