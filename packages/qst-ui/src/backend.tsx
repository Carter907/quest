import { createContext, useContext, type ReactNode } from 'react';
import type { RenderedGuideBlock } from './markdown';
import type { curriculum, graph, practice, quiz, quizzes } from './models';
import type { CurriculumStore } from './stores/curriculumStore';
import type { LayoutStore } from './stores/layoutStore';
import type { PracticeStore } from './stores/practiceStore';
import type { QuizStore } from './stores/quizStore';
import type { LineRange } from './stores/segments';
import type { WorkspaceMode } from './stores/types';
import type { NotesBackend } from './stores/viewer/notesBackend';
import type { NotesStore } from './stores/viewer/notesStore';

export interface QstCapabilities {
  mathliveFontsDir: string;
}

export interface QstBackend {
  readonly capabilities: QstCapabilities;
  loadGuide(guideId: string): Promise<graph.GuideDetailDTO>;
  loadAllItems(): Promise<quiz.QuizItemDTO[]>;
  loadStandaloneQuiz(quizId: string): Promise<quizzes.StandaloneQuizDetailDTO>;
  loadCurriculum(curriculumId: string): Promise<curriculum.CurriculumDetailDTO>;

  loadPracticeHistory(): Promise<Record<string, practice.PracticeRecordDTO>>;
  recordPracticeAttempt(
    itemId: string,
    guideId: string,
    correct: boolean
  ): Promise<Record<string, practice.PracticeRecordDTO>>;

  loadQuizHistory(): Promise<Record<string, practice.QuizPracticeRecordDTO>>;
  recordQuizAttempt(
    quizId: string,
    itemId: string,
    correct: boolean
  ): Promise<Record<string, practice.QuizPracticeRecordDTO>>;

  loadCurriculumChecks(): Promise<Record<string, boolean>>;
  setCurriculumCheck(
    checkKey: string,
    completed: boolean
  ): Promise<Record<string, boolean>>;

  /** Omit when the app has no notes. */
  readonly notes?: NotesBackend;

  resolveMaterialUrl?(dataPath?: string): string;
  /**
   * Maps an image source to a loadable URL. `sourceDir` is the workspace-relative folder of the
   * file that references it. Omit when content already has loadable URLs, as in published graphs.
   */
  resolveImageUrl?(src: string, sourceDir: string): string;
  /** Changes when `resolveImageUrl` gives new URLs because an image was edited. Must be observable. */
  readonly imageVersion?: string;
  openMaterial?(material: curriculum.CurriculumMaterialDTO): Promise<void> | void;
  openExternalUrl?(url: string): Promise<void> | void;
}

export interface QstAppState {
  readonly graph: graph.GraphDTO | null;
  readonly storageNamespace: string;
  readonly workspaceMode: WorkspaceMode;
  /** Shown by `StatusBar`. Omit when the app reports messages another way. */
  readonly statusMessage?: string;
  showCommandPalette: boolean;

  readonly selectedGuideId: string;
  readonly selectedGuide: graph.GuideDetailDTO | null;
  readonly guideRenderedBlocks: RenderedGuideBlock[];
  readonly learningPath: string[];
  readonly quizItems: quiz.QuizItemDTO[];
  /** Highlighted lines of the selected guide, sorted and non-overlapping. Empty when none. */
  readonly selectedRanges: readonly LineRange[];

  readonly layout: LayoutStore<string>;
  readonly practice: PracticeStore;
  readonly quiz: QuizStore;
  readonly curriculum: CurriculumStore;
  /** Omit when the app has no notes. */
  readonly notes?: NotesStore;

  setWorkspaceMode(mode: WorkspaceMode): void;
  selectGuide(id: string): Promise<void>;
  clearLineAnchor(): void;
  getActiveSegment(): string;
  doesBlockOverlapSelection(blk: RenderedGuideBlock): boolean;
  handleBlockAnchorClick(blk: RenderedGuideBlock, e: { shiftKey: boolean }): void;
  copyCurrentLink?(): Promise<boolean>;
}

interface QstContextValue {
  backend: QstBackend;
  store: QstAppState;
  renderEssayDictationSlot?: (args: {
    cardId: string;
    disabled: boolean;
    onTranscript: (text: string) => void;
  }) => ReactNode;
}

const QstContext = createContext<QstContextValue | null>(null);

export function QstProvider({
  backend,
  store,
  renderEssayDictationSlot,
  children
}: {
  backend: QstBackend;
  store: QstAppState;
  renderEssayDictationSlot?: QstContextValue['renderEssayDictationSlot'];
  children: ReactNode;
}) {
  return (
    <QstContext.Provider value={{ backend, store, renderEssayDictationSlot }}>
      {children}
    </QstContext.Provider>
  );
}

export function useQstContext(): QstContextValue {
  const ctx = useContext(QstContext);
  if (!ctx) {
    throw new Error('useQstContext must be used inside <QstProvider>');
  }
  return ctx;
}

export function useQstBackend(): QstBackend {
  return useQstContext().backend;
}

export function useQstCapabilities(): QstCapabilities {
  return useQstContext().backend.capabilities;
}

export function useQstStore<T extends QstAppState = QstAppState>(): T {
  return useQstContext().store as T;
}
