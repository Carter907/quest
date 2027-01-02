import type { QstAppState } from '../../backend';

/** Reopens a practice session in progress as it is, so its answers aren't lost. */
export function openGuidePractice({ practice, selectedGuideId }: QstAppState): void {
  void (practice.practiceStage === 'running'
    ? practice.openPracticeTab()
    : practice.openPracticeTab('guide', selectedGuideId, { forceOverview: true }));
}

export function guidePracticeLabel({ practice, quizItems }: QstAppState): string {
  if (practice.practiceStage === 'running') return 'Continue practice';
  return `Practice ${quizItems.length} ${quizItems.length === 1 ? 'question' : 'questions'}`;
}

export function openGuideOnMap({ layout }: QstAppState): void {
  // The map moves to a guide it hasn't just shown, so this brings the guide back into view
  // even if the map was last panned away from it.
  layout.metroMapLastSelectedGuideId = null;
  layout.setGraphCenterView('map');
  layout.closeMobileDrawers();
}
