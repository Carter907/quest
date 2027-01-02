import type { ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import GuideDetails from './GuideDetails';
import PracticeRunner from '../practice/PracticeRunner';

export interface NodeInspectorExtraTab {
  id: string;
  label: ReactNode;
  content: ReactNode;
}

export interface NodeInspectorProps {
  extraTabs?: NodeInspectorExtraTab[];
  detailsOverride?: ReactNode;
  quickActionsExtra?: ReactNode;
}

const NodeInspector = observer(function NodeInspector({
  extraTabs = [],
  detailsOverride,
  quickActionsExtra
}: NodeInspectorProps) {
  const studio = useQstStore();
  const guide = studio.selectedGuide;
  const activeTab = studio.layout.activeRightTab;
  const activeExtraTab = extraTabs.find((t) => t.id === activeTab);

  return (
    <section className="bg-surface border-l border-border flex flex-col overflow-hidden h-full">
      <div className="h-10 px-2.5 border-b border-border bg-card flex justify-between items-center shrink-0">
        <div className="editorial-tab-group border-b-0 h-full items-end">
          <button
            type="button"
            className={`editorial-tab h-full ${
              activeTab === 'inspector' ? 'is-active' : ''
            }`}
            onClick={() => {
              studio.layout.activeRightTab = 'inspector';
            }}
          >
            Details
          </button>
          {extraTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`editorial-tab h-full ${
                activeTab === tab.id ? 'is-active' : ''
              }`}
              onClick={() => {
                studio.layout.setActiveRightTab(tab.id);
              }}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            className={`editorial-tab h-full ${
              activeTab === 'practice' ? 'is-active' : ''
            }`}
            onClick={() => void studio.practice.openPracticeTab()}
          >
            Practice
            {studio.practice.practiceStage === 'running' &&
              activeTab !== 'practice' && (
                <span
                  className="inline-block w-[6px] h-[6px] rounded-full bg-status-success ml-[2px] align-middle"
                  title="Active practice session in progress"
                />
              )}
          </button>
        </div>

        <button
          type="button"
          className="bg-transparent border-0 border-b border-transparent text-dim text-[11px] cursor-pointer px-1 py-0.5 rounded-none hover:text-main hover:border-b-border-focus"
          onClick={() => {
            studio.layout.setRightPaneOpen(false);
          }}
          title="Close Right Panel"
        >
          Hide
        </button>
      </div>

      {activeTab === 'inspector' ? (
        detailsOverride !== undefined ? (
          detailsOverride
        ) : guide ? (
          <GuideDetails key={guide.id} guide={guide} actionsExtra={quickActionsExtra} />
        ) : (
          <div className="flex-1 flex items-center justify-center text-dim text-xs p-4 text-center">
            Select a guide from the sidebar to inspect details.
          </div>
        )
      ) : activeExtraTab ? (
        activeExtraTab.content
      ) : (
        <PracticeRunner />
      )}
    </section>
  );
});

export default NodeInspector;
