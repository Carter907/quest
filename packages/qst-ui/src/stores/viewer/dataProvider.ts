import type { GraphOverview, graph, quiz } from '../../models';

/** Where the viewer gets a graph from. */
export interface DataProvider {
  loadManifest(): Promise<GraphOverview>;
  loadGuide(guideId: string): Promise<graph.GuideDetailDTO>;
  loadAllItems(): Promise<quiz.QuizItemDTO[]>;
  /** Makes the next load read everything again. */
  clearCache(): void;
}
