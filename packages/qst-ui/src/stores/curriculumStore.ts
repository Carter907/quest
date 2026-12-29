import { action, computed, makeObservable, observable, runInAction } from 'mobx';
import type { QstBackend } from '../backend';
import type { curriculum, practice, quiz, quizzes } from '../models';
import { saveCurriculumChecks } from '../storage';
import { hydrateCurriculumDetail } from './curriculumProgress';
import type { CurriculumInspectorTab, WorkspaceMode } from './types';

export interface CurriculumStoreHost {
  readonly backend: QstBackend;
  readonly allItems: quiz.QuizItemDTO[];
  readonly practiceHistory: Record<string, practice.PracticeRecordDTO>;
  readonly standaloneQuizzes: quizzes.StandaloneQuizSummaryDTO[];
  readonly quizHistory: Record<string, practice.QuizPracticeRecordDTO>;
  readonly isCompactViewport: boolean;
  workspaceMode: WorkspaceMode;
  curriculumSidebarOpen: boolean;
  activeCurriculumTab: CurriculumInspectorTab;
  setStatusMessage(msg: string): void;
  syncUrl(replace?: boolean): void;
  selectGuide(id: string): Promise<void>;
  selectStandaloneQuiz(id: string): Promise<void>;
}

export class CurriculumStore {
  private readonly host: CurriculumStoreHost;

  private rawSummaries: curriculum.CurriculumSummaryDTO[] = [];
  private rawDetailsById = new Map<string, curriculum.CurriculumDetailDTO>();

  selectedCurriculumId: string = '';
  selectedUnitId: string = '';
  loadingCurriculum: boolean = false;
  showIncompleteOnly: boolean = false;
  curriculumChecks: Record<string, boolean> = {};

  constructor(host: CurriculumStoreHost) {
    this.host = host;
    makeObservable<CurriculumStore, 'rawSummaries' | 'rawDetailsById' | 'setRawDetail'>(this, {
      rawSummaries: observable,
      rawDetailsById: observable,
      selectedCurriculumId: observable,
      selectedUnitId: observable,
      loadingCurriculum: observable,
      showIncompleteOnly: observable,
      curriculumChecks: observable,
      curriculums: computed,
      selectedCurriculum: computed,
      selectedCurriculumUnit: computed,
      loadHistory: action.bound,
      replaceChecks: action.bound,
      resetChecks: action.bound,
      setSummaries: action.bound,
      onCurriculumsRefreshed: action.bound,
      setRawDetail: action.bound,
      selectCurriculum: action,
      selectCurriculumUnit: action.bound,
      toggleCurriculumCheck: action.bound,
      toggleShowIncompleteOnly: action.bound,
      jumpToNextIncompleteUnit: action.bound,
      openCurriculumGuide: action.bound,
      openCurriculumQuiz: action.bound
    });
  }

  async loadHistory() {
    const checks = await this.host.backend.loadCurriculumChecks();
    runInAction(() => {
      this.curriculumChecks = checks;
    });
  }

  replaceChecks(next: Record<string, boolean>) {
    this.curriculumChecks = next;
    saveCurriculumChecks(next);
  }

  resetChecks() {
    this.curriculumChecks = {};
  }

  setSummaries(list: curriculum.CurriculumSummaryDTO[]) {
    this.rawSummaries = list || [];
    this.rawDetailsById.clear();
  }

  /** Shows new versions of the curriculums, staying on the same unit if it still exists. */
  onCurriculumsRefreshed(
    list: curriculum.CurriculumSummaryDTO[],
    selected: curriculum.CurriculumDetailDTO | null
  ) {
    const current = this.rawDetailsById.get(this.selectedCurriculumId);
    this.setSummaries(list);
    if (!list.some((c) => c.id === this.selectedCurriculumId)) {
      this.selectedCurriculumId = '';
      this.selectedUnitId = '';
      return;
    }
    const detail = selected?.id === this.selectedCurriculumId ? selected : current;
    if (detail) {
      this.setRawDetail(detail);
      if (!detail.units.some((u) => u.id === this.selectedUnitId)) {
        this.selectedUnitId = detail.units[0]?.id || '';
      }
    }
  }

  protected setRawDetail(detail: curriculum.CurriculumDetailDTO) {
    this.rawDetailsById.set(detail.id, detail);
  }

  get curriculums(): curriculum.CurriculumSummaryDTO[] {
    const inputs = {
      allItems: this.host.allItems,
      standaloneQuizzes: this.host.standaloneQuizzes,
      practiceHistory: this.host.practiceHistory,
      quizHistory: this.host.quizHistory,
      curriculumChecks: this.curriculumChecks
    };
    return this.rawSummaries.map((s) => {
      const detail = this.rawDetailsById.get(s.id);
      if (!detail) return s;
      const hydrated = hydrateCurriculumDetail(detail, inputs);
      return {
        ...s,
        progress: hydrated.progress
      };
    });
  }

  get selectedCurriculum(): curriculum.CurriculumDetailDTO | null {
    if (!this.selectedCurriculumId) return null;
    const raw = this.rawDetailsById.get(this.selectedCurriculumId);
    if (!raw) return null;
    return hydrateCurriculumDetail(raw, {
      allItems: this.host.allItems,
      standaloneQuizzes: this.host.standaloneQuizzes,
      practiceHistory: this.host.practiceHistory,
      quizHistory: this.host.quizHistory,
      curriculumChecks: this.curriculumChecks
    });
  }

  get selectedCurriculumUnit(): curriculum.CurriculumUnitDTO | null {
    const detail = this.selectedCurriculum;
    if (!detail || !detail.units || detail.units.length === 0) return null;
    return detail.units.find((u) => u.id === this.selectedUnitId) || detail.units[0] || null;
  }

  async selectCurriculum(
    curriculumId: string,
    opts?: { unitId?: string; skipUrlSync?: boolean }
  ) {
    if (!curriculumId) return;
    this.loadingCurriculum = true;
    try {
      const detail = await this.host.backend.loadCurriculum(curriculumId);
      runInAction(() => {
        this.rawDetailsById.set(curriculumId, detail);
        this.selectedCurriculumId = curriculumId;

        const units = detail.units || [];
        if (opts?.unitId && units.some((u) => u.id === opts.unitId)) {
          this.selectedUnitId = opts.unitId;
        } else if (!units.some((u) => u.id === this.selectedUnitId)) {
          this.selectedUnitId = units[0]?.id || '';
        }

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

        if (this.host.isCompactViewport) {
          this.host.curriculumSidebarOpen = false;
        }
      });

      if (!opts?.skipUrlSync) {
        this.host.syncUrl(false);
      }
    } catch (err: any) {
      this.host.setStatusMessage(`Failed to load curriculum: ${err?.message || err}`);
    } finally {
      runInAction(() => {
        this.loadingCurriculum = false;
      });
    }
  }

  selectCurriculumUnit(unitId: string) {
    if (!unitId || this.selectedUnitId === unitId) return;
    this.selectedUnitId = unitId;
    this.host.syncUrl(false);
  }

  async toggleCurriculumCheck(checkKey: string, completed: boolean) {
    if (!checkKey) return;
    const next = await this.host.backend.setCurriculumCheck(checkKey, completed);
    runInAction(() => {
      this.curriculumChecks = next;
    });
  }

  toggleShowIncompleteOnly() {
    this.showIncompleteOnly = !this.showIncompleteOnly;
  }

  jumpToNextIncompleteUnit() {
    const detail = this.selectedCurriculum;
    if (!detail || !detail.units || detail.units.length === 0) return;
    const next = detail.units.find(
      (u) => u.progress.total > 0 && u.progress.completed < u.progress.total
    );
    if (next) {
      this.selectCurriculumUnit(next.id);
    } else if (detail.signoff_checklist.length > 0) {
      this.host.activeCurriculumTab = 'signoff';
    }
  }

  async openCurriculumGuide(guideId: string) {
    if (!guideId) return;
    this.host.workspaceMode = 'graph';
    await this.host.selectGuide(guideId);
  }

  async openCurriculumQuiz(quizId: string) {
    if (!quizId) return;
    this.host.workspaceMode = 'quizzes';
    await this.host.selectStandaloneQuiz(quizId);
  }

  resolveMaterialUrl(dataPath?: string): string {
    if (!dataPath) return '';
    return this.host.backend.resolveMaterialUrl?.(dataPath) || '';
  }
}
