import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { studio } from '../../state';
import type { graph } from '../../../wailsjs/go/models';

const GuideSidebar = observer(function GuideSidebar() {
  const [selectedScope, setSelectedScope] = useState<string>('all');
  const [guideSearchQuery, setGuideSearchQuery] = useState<string>('');

  if (!studio.graph) return null;

  const q = guideSearchQuery.trim().toLowerCase();
  const filteredGuides: graph.GuideSummaryDTO[] = studio.graph.guides.filter((g) => {
    const matchesScope = selectedScope === 'all' || g.scope === selectedScope;
    const matchesQuery =
      !q || g.id.toLowerCase().includes(q) || g.scope.toLowerCase().includes(q);
    return matchesScope && matchesQuery;
  });

  function getGuidePracticeStats(guideId: string) {
    let attempted = 0;
    let correct = 0;
    if (studio.practiceHistory) {
      for (const rec of Object.values(studio.practiceHistory)) {
        if (rec.guide_id === guideId) {
          if (rec.attempts > 0) attempted++;
          if (rec.last_correct) correct++;
        }
      }
    }
    return { attempted, correct };
  }

  return (
    <aside className="bg-surface border-r border-border flex flex-col overflow-hidden h-full">
      <div className="px-2.5 py-2 border-b border-border flex flex-col gap-1.5">
        <div className="flex justify-between items-center">
          <span className="text-[10px] font-bold uppercase tracking-[0.5px] text-dim">
            Guides ({filteredGuides.length})
          </span>
          <button
            type="button"
            className="bg-transparent border-none text-dim text-[10px] cursor-pointer px-1 py-px rounded-[2px] hover:text-main"
            onClick={() => {
              studio.leftPaneOpen = false;
            }}
            title="Collapse Guide Navigator (Ctrl+B)"
          >
            Hide
          </button>
        </div>

        <input
          type="text"
          value={guideSearchQuery}
          onChange={(e) => setGuideSearchQuery(e.target.value)}
          placeholder="Filter guides..."
          className="w-full bg-card border border-border rounded px-[7px] py-1 text-[11px] text-main focus:outline-none focus:border-border-focus"
        />

        <div className="flex flex-wrap gap-[3px]">
          <button
            type="button"
            className={`border rounded-[3px] text-[9px] capitalize px-[5px] py-px cursor-pointer transition-all duration-100 ${
              selectedScope === 'all'
                ? 'bg-accent text-dark border-accent font-semibold'
                : 'bg-transparent border-border text-dim hover:text-main hover:border-border-focus'
            }`}
            onClick={() => setSelectedScope('all')}
          >
            All
          </button>
          {studio.graph.scopes.map((sc) => (
            <button
              key={sc}
              type="button"
              className={`border rounded-[3px] text-[9px] capitalize px-[5px] py-px cursor-pointer transition-all duration-100 ${
                selectedScope === sc
                  ? 'bg-accent text-dark border-accent font-semibold'
                  : 'bg-transparent border-border text-dim hover:text-main hover:border-border-focus'
              }`}
              onClick={() => setSelectedScope(sc)}
            >
              {sc}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-1 flex flex-col gap-px">
        {filteredGuides.map((guide) => {
          const stats = getGuidePracticeStats(guide.id);
          const isSelected = guide.id === studio.selectedGuideId;
          return (
            <button
              key={guide.id}
              type="button"
              className={`flex justify-between items-center w-full text-left border rounded px-2 py-[5px] cursor-pointer transition-colors duration-75 ${
                isSelected
                  ? 'bg-selection border-border'
                  : 'bg-transparent border-transparent hover:bg-card-hover'
              }`}
              onClick={() => void studio.selectGuide(guide.id)}
            >
              <span
                className={`text-[11px] whitespace-nowrap overflow-hidden text-ellipsis mr-1.5 ${
                  isSelected ? 'font-semibold text-accent' : 'font-medium text-main'
                }`}
              >
                {guide.id}
              </span>
              <div className="flex items-center gap-[5px] shrink-0">
                {stats.attempted > 0 && (
                  <span
                    className={`text-[8px] font-mono px-1 rounded-[2px] bg-card border leading-[1.4] ${
                      stats.correct === stats.attempted
                        ? 'text-[#3ec76f] border-[#3ec76f]/30'
                        : 'text-dim border-border'
                    }`}
                    title={`${stats.correct}/${stats.attempted} questions mastered`}
                  >
                    {stats.correct}/{stats.attempted}
                  </span>
                )}
                <span className="text-[9px] text-dim uppercase font-semibold shrink-0">
                  {guide.scope}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </aside>
  );
});

export default GuideSidebar;
