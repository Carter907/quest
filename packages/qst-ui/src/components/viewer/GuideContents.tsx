import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { pluralize } from '../../stores/viewer/graphSummary';
import type { GuideList, GuideSection } from '../../stores/viewer/guideLists';
import { useViewer } from './useViewer';

const GuideProgress = observer(function GuideProgress({ guideId }: { guideId: string }) {
  const studio = useViewer();
  const progress = studio.practiceProgressByGuide.get(guideId);
  if (!progress) return null;
  const { correct, total } = progress;
  return (
    <span
      className="ml-auto shrink-0 font-mono text-[11px] text-dim"
      title={`${correct} of ${total} practice questions correct`}
    >
      {correct}/{total}
    </span>
  );
});

function Section({ section, firstNumber }: { section: GuideSection; firstNumber?: number }) {
  const studio = useViewer();
  return (
    <section className="mt-6">
      {section.heading && (
        <h3 className="m-0 mb-1 px-2 font-serif text-[16px] font-semibold text-main">
          {section.heading}
        </h3>
      )}
      <ul className="m-0 p-0 list-none">
        {section.guideIds.map((id, index) => (
          <li key={`${id}-${index}`}>
            <button
              type="button"
              className="w-full flex items-baseline gap-3 px-2 py-[7px] bg-transparent border-none text-left text-[13.5px] leading-[1.4] text-body cursor-pointer hover:bg-tint hover:text-main"
              onClick={() => studio.openGuide(id)}
            >
              {firstNumber !== undefined && (
                <span className="w-5 shrink-0 text-right font-mono text-[11px] text-dim">
                  {firstNumber + index}
                </span>
              )}
              <span className="min-w-0">{id}</span>
              <GuideProgress guideId={id} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Sections({ list }: { list: GuideList }) {
  let next = 1;
  return list.sections.map((section, index) => {
    const firstNumber = next;
    next += section.guideIds.length;
    return (
      <Section
        key={index}
        section={section}
        firstNumber={list.ordered ? firstNumber : undefined}
      />
    );
  });
}

/** Every guide in the graph, a tour at a time. */
const GuideContents = observer(function GuideContents() {
  const studio = useViewer();
  const { guideLists } = studio;
  const [selected, setSelected] = useState(0);
  const list = guideLists[selected] ?? guideLists[0];
  if (!list) return null;

  return (
    <div className="mt-12">
      {guideLists.length > 1 ? (
        <div className="border-b border-border">
          <div
            className="editorial-tab-group border-b-0 flex-wrap"
            role="tablist"
            aria-label="Tours"
          >
            {guideLists.map((option, index) => (
              <button
                key={index}
                type="button"
                role="tab"
                aria-selected={option === list}
                className={`editorial-tab ${option === list ? 'is-active' : ''}`}
                onClick={() => setSelected(index)}
              >
                {option.name}
                <span className="text-[10px] font-medium text-dim font-mono">
                  {option.guideCount}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-baseline justify-between gap-4 px-2 pb-2 border-b border-border">
          <h2 className="m-0 text-[13px] font-semibold text-main">{list.name}</h2>
          <span className="shrink-0 text-xs text-dim">{pluralize(list.guideCount, 'guide')}</span>
        </div>
      )}
      <Sections list={list} />
    </div>
  );
});

export default GuideContents;
