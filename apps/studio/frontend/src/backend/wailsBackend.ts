import type { QstBackend, QstCapabilities } from '@qst/ui/backend';
import type { curriculum, graph, practice, quiz, quizzes } from '@qst/ui/models';
import type { ThemeMode } from '@qst/ui/stores/types';
import {
  BrowserOpenURL,
  WindowSetDarkTheme,
  WindowSetLightTheme
} from '../../wailsjs/runtime/runtime.js';
import {
  GetCurriculum,
  GetCurriculumProgress,
  GetGuide,
  GetPracticeHistory,
  GetQuizItems,
  GetQuizPracticeHistory,
  GetStandaloneQuiz,
  OpenExternalURL,
  OpenWorkspaceMaterial,
  RecordPracticeAttempt,
  RecordQuizAttempt,
  SetCurriculumCheck
} from '../../wailsjs/go/main/App.js';
import { resolveWorkspaceImageUrl } from './workspaceMedia';

export class WailsBackend implements QstBackend {
  readonly capabilities: QstCapabilities = {
    mathliveFontsDir: '/mathlive/fonts'
  };

  private readonly getGraphDir: () => string;

  constructor(getGraphDir: () => string) {
    this.getGraphDir = getGraphDir;
  }

  async loadGuide(guideId: string): Promise<graph.GuideDetailDTO> {
    const dir = this.getGraphDir();
    if (!dir) throw new Error('No workspace loaded');
    return (await GetGuide(dir, guideId)) as unknown as graph.GuideDetailDTO;
  }

  async loadAllItems(): Promise<quiz.QuizItemDTO[]> {
    const dir = this.getGraphDir();
    if (!dir) return [];
    const items = await GetQuizItems(dir, '');
    return (items || []) as unknown as quiz.QuizItemDTO[];
  }

  async loadStandaloneQuiz(quizId: string): Promise<quizzes.StandaloneQuizDetailDTO> {
    const dir = this.getGraphDir();
    if (!dir) throw new Error('No workspace loaded');
    return (await GetStandaloneQuiz(dir, quizId)) as unknown as quizzes.StandaloneQuizDetailDTO;
  }

  async loadCurriculum(curriculumId: string): Promise<curriculum.CurriculumDetailDTO> {
    const dir = this.getGraphDir();
    if (!dir) throw new Error('No workspace loaded');
    return (await GetCurriculum(dir, curriculumId)) as unknown as curriculum.CurriculumDetailDTO;
  }

  async loadPracticeHistory(): Promise<Record<string, practice.PracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    const hist = await GetPracticeHistory(dir);
    return (hist || {}) as unknown as Record<string, practice.PracticeRecordDTO>;
  }

  async recordPracticeAttempt(
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<Record<string, practice.PracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    await RecordPracticeAttempt(dir, itemId, guideId, correct);
    return this.loadPracticeHistory();
  }

  async loadQuizHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    const hist = await GetQuizPracticeHistory(dir);
    return (hist || {}) as unknown as Record<string, practice.QuizPracticeRecordDTO>;
  }

  async recordQuizAttempt(
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<Record<string, practice.QuizPracticeRecordDTO>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    await RecordQuizAttempt(dir, quizId, itemId, correct);
    return this.loadQuizHistory();
  }

  async loadCurriculumChecks(): Promise<Record<string, boolean>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    const raw = await GetCurriculumProgress(dir);
    const out: Record<string, boolean> = {};
    if (raw) {
      for (const [k, v] of Object.entries(raw)) {
        if (v?.completed) out[k] = true;
      }
    }
    return out;
  }

  async setCurriculumCheck(
    checkKey: string,
    completed: boolean
  ): Promise<Record<string, boolean>> {
    const dir = this.getGraphDir();
    if (!dir) return {};
    const raw = await SetCurriculumCheck(dir, checkKey, completed);
    const out: Record<string, boolean> = {};
    if (raw) {
      for (const [k, v] of Object.entries(raw)) {
        if (v?.completed) out[k] = true;
      }
    }
    return out;
  }

  resolveImageUrl(src: string, sourceDir: string): string {
    return resolveWorkspaceImageUrl(src, sourceDir, this.getGraphDir());
  }

  async openMaterial(material: curriculum.CurriculumMaterialDTO): Promise<void> {
    const dir = this.getGraphDir();
    if (!dir || !material.path) return;
    await OpenWorkspaceMaterial(dir, material.path);
  }

  async openExternalUrl(url: string): Promise<void> {
    if (!url) return;
    try {
      await OpenExternalURL(url);
    } catch {
      BrowserOpenURL(url);
    }
  }

  setNativeTheme(theme: ThemeMode): void {
    try {
      if (theme === 'light') {
        WindowSetLightTheme();
      } else {
        WindowSetDarkTheme();
      }
    } catch {
      // ignore outside Wails runtime
    }
  }
}
