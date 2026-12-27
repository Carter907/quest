import type { BundleManifest, curriculum, graph, quiz, quizzes } from '@qst/ui/models';

export interface DataProvider {
  loadManifest(): Promise<BundleManifest>;
  loadGuide(guideId: string): Promise<graph.GuideDetailDTO>;
  loadAllItems(): Promise<quiz.QuizItemDTO[]>;
  loadStandaloneQuiz(quizId: string): Promise<quizzes.StandaloneQuizDetailDTO>;
  loadCurriculum(curriculumId: string): Promise<curriculum.CurriculumDetailDTO>;
  resolveDataUrl(relPath: string): string;
  clearCache(): void;
}

export class FetchDataProvider implements DataProvider {
  private readonly baseUrl: string;
  private manifestCache: BundleManifest | null = null;
  private itemsCache: quiz.QuizItemDTO[] | null = null;
  private guideCache = new Map<string, graph.GuideDetailDTO>();
  private quizCache = new Map<string, quizzes.StandaloneQuizDetailDTO>();
  private curriculumCache = new Map<string, curriculum.CurriculumDetailDTO>();

  constructor(baseUrl = '/data') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  resolveDataUrl(relPath: string): string {
    const cleanRel = relPath.replace(/^\/+/, '');
    return `${this.baseUrl}/${cleanRel}`;
  }

  clearCache() {
    this.manifestCache = null;
    this.itemsCache = null;
    this.guideCache.clear();
    this.quizCache.clear();
    this.curriculumCache.clear();
  }

  private async fetchJSON<T>(relPath: string): Promise<T> {
    const cleanRel = relPath.replace(/^\/+/, '');
    const url = `${this.baseUrl}/${cleanRel}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' }
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch ${cleanRel} (${res.status} ${res.statusText})`);
    }
    return (await res.json()) as T;
  }

  async loadManifest(): Promise<BundleManifest> {
    if (this.manifestCache) return this.manifestCache;
    const manifest = await this.fetchJSON<BundleManifest>('manifest.json');
    if (!manifest || !manifest.graph) {
      throw new Error('Invalid manifest.json payload');
    }
    manifest.graph.authors = manifest.graph.authors || [];
    manifest.graph.license = manifest.graph.license || null;
    manifest.graph.scopes = manifest.graph.scopes || [];
    manifest.graph.tours = manifest.graph.tours || [];
    manifest.graph.guides = manifest.graph.guides || [];
    manifest.standalone_quizzes = manifest.standalone_quizzes || [];
    manifest.curriculums = manifest.curriculums || [];
    manifest.item_counts_by_guide = manifest.item_counts_by_guide || {};
    this.manifestCache = manifest;
    return manifest;
  }

  async loadGuide(guideId: string): Promise<graph.GuideDetailDTO> {
    const cached = this.guideCache.get(guideId);
    if (cached) return cached;

    const manifest = await this.loadManifest();
    const summary = manifest.graph.guides.find((g) => g.id === guideId);
    if (!summary || !summary.data_path) {
      throw new Error(`Guide "${guideId}" not found in manifest`);
    }

    const detail = await this.fetchJSON<graph.GuideDetailDTO>(summary.data_path);
    detail.prerequisites = detail.prerequisites || [];
    detail.sub_guides = detail.sub_guides || [];
    detail.tags = detail.tags || [];
    this.guideCache.set(guideId, detail);
    return detail;
  }

  async loadAllItems(): Promise<quiz.QuizItemDTO[]> {
    if (this.itemsCache) return this.itemsCache;
    try {
      const items = await this.fetchJSON<quiz.QuizItemDTO[]>('items.json');
      this.itemsCache = Array.isArray(items) ? items : [];
    } catch {
      this.itemsCache = [];
    }
    return this.itemsCache;
  }

  async loadStandaloneQuiz(quizId: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    const cached = this.quizCache.get(quizId);
    if (cached) return cached;

    const manifest = await this.loadManifest();
    const summary = manifest.standalone_quizzes.find((q) => q.id === quizId);
    if (!summary || !summary.data_path) {
      throw new Error(`Standalone quiz "${quizId}" not found in manifest`);
    }

    const detail = await this.fetchJSON<quizzes.StandaloneQuizDetailDTO>(summary.data_path);
    detail.tags = detail.tags || [];
    detail.related_guides = detail.related_guides || [];
    detail.items = detail.items || [];
    this.quizCache.set(quizId, detail);
    return detail;
  }

  async loadCurriculum(curriculumId: string): Promise<curriculum.CurriculumDetailDTO> {
    const cached = this.curriculumCache.get(curriculumId);
    if (cached) return cached;

    const manifest = await this.loadManifest();
    const summary = (manifest.curriculums || []).find((c) => c.id === curriculumId);
    if (!summary || !summary.data_path) {
      throw new Error(`Curriculum "${curriculumId}" not found in manifest`);
    }

    const detail = await this.fetchJSON<curriculum.CurriculumDetailDTO>(summary.data_path);
    detail.tags = detail.tags || [];
    detail.resources = detail.resources || { primary_spine: [], triage: [] };
    detail.resources.primary_spine = detail.resources.primary_spine || [];
    detail.resources.triage = detail.resources.triage || [];
    detail.units = detail.units || [];
    detail.signoff_checklist = detail.signoff_checklist || [];
    this.curriculumCache.set(curriculumId, detail);
    return detail;
  }
}
