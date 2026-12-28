import type { QstBackend, QstCapabilities } from '@qst/ui/backend';
import type { curriculum, graph, practice, quiz, quizzes } from '@qst/ui/models';
import type { ThemeMode } from '@qst/ui/stores/types';
import type { StudioClient } from './studioClient';

/** Gives the shared learner components the graph that is open in Studio. */
export class StudioBackend implements QstBackend {
  readonly capabilities: QstCapabilities;

  private readonly client: StudioClient;
  private readonly getGraphDir: () => string;

  constructor(client: StudioClient, getGraphDir: () => string) {
    this.client = client;
    this.capabilities = { mathliveFontsDir: client.mathliveFontsDir };
    this.getGraphDir = getGraphDir;
  }

  async loadGuide(guideId: string): Promise<graph.GuideDetailDTO> {
    return this.client.getGuide(this.requireGraphDir(), guideId);
  }

  async loadAllItems(): Promise<quiz.QuizItemDTO[]> {
    const dir = this.getGraphDir();
    if (!dir) return [];
    return (await this.client.getQuizItems(dir, '')) || [];
  }

  async loadStandaloneQuiz(quizId: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    return this.client.getStandaloneQuiz(this.requireGraphDir(), quizId);
  }

  async loadCurriculum(curriculumId: string): Promise<curriculum.CurriculumDetailDTO> {
    return this.client.getCurriculum(this.requireGraphDir(), curriculumId);
  }

  async loadPracticeHistory(): Promise<Record<string, practice.PracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    return this.client.getPracticeHistory(dir);
  }

  async recordPracticeAttempt(
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<Record<string, practice.PracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    await this.client.recordPracticeAttempt(dir, itemId, guideId, correct);
    return this.loadPracticeHistory();
  }

  async loadQuizHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    return this.client.getQuizPracticeHistory(dir);
  }

  async recordQuizAttempt(
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    await this.client.recordQuizAttempt(dir, quizId, itemId, correct);
    return this.loadQuizHistory();
  }

  async loadCurriculumChecks(): Promise<Record<string, boolean>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    return this.client.getCurriculumChecks(dir);
  }

  async setCurriculumCheck(
    checkKey: string,
    completed: boolean
  ): Promise<Record<string, boolean>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    return this.client.setCurriculumCheck(dir, checkKey, completed);
  }

  resolveImageUrl(src: string, sourceDir: string): string {
    return this.client.resolveImageUrl(src, sourceDir, this.getGraphDir());
  }

  async openMaterial(material: curriculum.CurriculumMaterialDTO): Promise<void> {
    const dir = this.getGraphDir();
    if (!dir || !material.path) return;
    await this.client.openWorkspaceMaterial(dir, material.path);
  }

  async openExternalUrl(url: string): Promise<void> {
    if (!url) return;
    await this.client.openExternalUrl(url);
  }

  setNativeTheme(theme: ThemeMode): void {
    this.client.setNativeTheme(theme);
  }

  private requireGraphDir(): string {
    const dir = this.getGraphDir();
    if (!dir) throw new Error('No workspace loaded');
    return dir;
  }
}
