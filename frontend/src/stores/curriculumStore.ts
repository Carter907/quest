import { makeAutoObservable } from 'mobx';
import {
  GetCurriculum,
  ListCurriculums,
  OpenExternalURL,
  OpenWorkspaceMaterial,
  SetCurriculumCheck
} from '../../wailsjs/go/main/App.js';
import type { curriculum } from '../../wailsjs/go/models';
import type { CurriculumInspectorTab, WorkspaceMode } from './types';

export interface CurriculumStoreHost {
  readonly graphDir: string;
  readonly isCompactViewport: boolean;
  readonly workspaceMode: WorkspaceMode;
  activeCurriculumTab: CurriculumInspectorTab;
  curriculumSidebarOpen: boolean;
  curriculumInspectorOpen: boolean;
  setWorkspaceMode(mode: WorkspaceMode): void;
  setStatusMessage(msg: string): void;
  selectGuide(id: string): Promise<void>;
  selectStandaloneQuiz(quizID: string): Promise<void>;
}

export class CurriculumStore {
  private readonly host: CurriculumStoreHost;

  curriculums: curriculum.CurriculumSummaryDTO[] = [];
  curriculumsError: string = '';
  selectedCurriculumId: string = '';
  selectedCurriculum: curriculum.CurriculumDetailDTO | null = null;
  selectedCurriculumUnitId: string = '';

  constructor(host: CurriculumStoreHost) {
    this.host = host;
    makeAutoObservable<CurriculumStore, 'host'>(this, { host: false }, { autoBind: true });
  }

  get selectedCurriculumUnit(): curriculum.CurriculumUnitDTO | null {
    const units = this.selectedCurriculum?.units || [];
    if (units.length === 0) return null;
    return units.find((u) => u.id === this.selectedCurriculumUnitId) || units[0];
  }

  private syncSelectedCurriculumUnit(
    detail: curriculum.CurriculumDetailDTO | null,
    forceDefault = false
  ) {
    if (!detail || detail.units.length === 0) {
      this.selectedCurriculumUnitId = '';
      this.host.activeCurriculumTab = 'overview';
      return;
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
    if (!forceDefault && detail.units.some((u) => u.id === this.selectedCurriculumUnitId)) {
      return;
    }
    const firstIncomplete = detail.units.find(
      (u) => u.progress.total === 0 || u.progress.completed < u.progress.total
    );
    this.selectedCurriculumUnitId = firstIncomplete?.id || detail.units[0].id;
  }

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
        await this.selectCurriculum(this.selectedCurriculumId);
      } else if (autoSelectFirst || this.host.workspaceMode === 'curriculums') {
        await this.selectCurriculum(this.curriculums[0].id);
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
        this.selectedCurriculumId = '';
        this.selectedCurriculum = null;
        this.selectedCurriculumUnitId = '';
        if (this.host.workspaceMode === 'curriculums') {
          this.host.setWorkspaceMode('graph');
        }
        return;
      }
      const stillExists = list.some((c) => c.id === this.selectedCurriculumId);
      const targetId = stillExists ? this.selectedCurriculumId : list[0].id;
      const trackChanged = targetId !== this.selectedCurriculumId;
      this.selectedCurriculumId = targetId;
      this.selectedCurriculum = await GetCurriculum(this.host.graphDir, targetId);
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

  async selectCurriculum(curriculumID: string) {
    if (!this.host.graphDir || !curriculumID) return;
    const trackChanged = this.selectedCurriculumId !== curriculumID;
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
