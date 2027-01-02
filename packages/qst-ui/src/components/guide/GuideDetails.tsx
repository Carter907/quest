import { Fragment, useMemo, type ReactNode } from 'react';
import { observer } from 'mobx-react-lite';
import { useQstStore } from '../../backend';
import type { graph } from '../../models';
import { buildGuideOutline, findParentGuides, type OutlineSection } from '../../stores/guideOutline';
import MarkdownView from '../shared/MarkdownView';
import { guidePracticeLabel, openGuideOnMap, openGuidePractice } from './guideActions';

const LINK_CLASS =
  'bg-transparent border-none p-0 text-left cursor-pointer underline decoration-border-focus underline-offset-[3px] hover:text-main hover:decoration-current';
const ROW_CLASS =
  'bg-transparent border-none px-2 text-left leading-[1.4] cursor-pointer hover:bg-tint hover:text-main';

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="m-0 mb-1.5 font-sans text-xs font-semibold text-muted">{title}</h4>
      {children}
    </section>
  );
}

function GuideRow({ id, small, onOpen }: { id: string; small?: boolean; onOpen: (id: string) => void }) {
  return (
    <li className="flex -mx-2">
      <button
        type="button"
        className={`${ROW_CLASS} flex-1 min-w-0 text-body ${
          small ? 'py-1 text-[12.5px]' : 'py-2 text-[13.5px]'
        }`}
        onClick={() => onOpen(id)}
      >
        {id}
      </button>
    </li>
  );
}

function SectionRow({
  section,
  current,
  onJump,
  onOpen
}: {
  section: OutlineSection;
  current: boolean;
  onJump: (line: number) => void;
  onOpen: (id: string) => void;
}) {
  const { line, title, guideIds } = section;
  const ownGuide = guideIds.length === 1 && guideIds[0] === title ? title : undefined;
  return (
    <>
      <li className={`flex items-stretch -mx-2 ${current ? 'bg-selection' : ''}`}>
        <button
          type="button"
          className={`${ROW_CLASS} flex-1 min-w-0 py-2 text-[13.5px] ${
            current ? 'font-semibold text-main' : 'text-body'
          }`}
          aria-current={current ? 'location' : undefined}
          onClick={() => onJump(line)}
        >
          <MarkdownView source={title} inlineOnly as="span" />
        </button>
        {ownGuide && (
          <button
            type="button"
            className={`${LINK_CLASS} shrink-0 px-2 text-xs text-muted`}
            aria-label={`Open the full guide: ${ownGuide}`}
            onClick={() => onOpen(ownGuide)}
          >
            Full guide
          </button>
        )}
      </li>
      {!ownGuide &&
        guideIds.map((id) => (
          <li key={id} className="pl-3 py-1 text-xs text-muted">
            Full guide:{' '}
            <button type="button" className={LINK_CLASS} onClick={() => onOpen(id)}>
              {id}
            </button>
          </li>
        ))}
    </>
  );
}

const Outline = observer(function Outline({
  sections,
  onOpen
}: {
  sections: OutlineSection[];
  onOpen: (id: string) => void;
}) {
  const { layout } = useQstStore();
  const { readerLine } = layout;
  const current =
    readerLine === null
      ? undefined
      : sections.filter((section) => section.line <= readerLine).at(-1);

  function jump(line: number) {
    layout.jumpToReaderLine(line);
    layout.closeMobileDrawers();
  }

  return (
    <nav aria-label="On this page">
      <Group title="On this page">
        <ul className="m-0 p-0 list-none">
          {sections.map((section) => (
            <SectionRow
              key={section.line}
              section={section}
              current={section === current}
              onJump={jump}
              onOpen={onOpen}
            />
          ))}
        </ul>
      </Group>
    </nav>
  );
});

/** Where a guide fits in the graph, what is in it, and what to read before it. */
const GuideDetails = observer(function GuideDetails({
  guide,
  actionsExtra
}: {
  guide: graph.GuideDetailDTO;
  actionsExtra?: ReactNode;
}) {
  const studio = useQstStore();
  const { layout, learningPath, quizItems } = studio;
  const { sections, otherGuideIds } = useMemo(() => buildGuideOutline(guide), [guide]);
  const parents = findParentGuides(studio.graph?.guides ?? [], guide.id);
  const prerequisites = guide.prerequisites ?? [];
  const tags = guide.tags ?? [];
  const earlier = learningPath.filter((id) => id !== guide.id);
  const scope = guide.scope && guide.scope.charAt(0).toUpperCase() + guide.scope.slice(1);
  const onMap = layout.graphCenterView === 'map';

  function openGuide(id: string) {
    layout.closeMobileDrawers();
    void studio.selectGuide(id);
  }

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-5 flex flex-col gap-[22px]">
        <header>
          {(scope || parents.length > 0) && (
            <p className="m-0 mb-1 text-xs text-muted">
              {scope && <span className="font-semibold text-body">{scope}</span>}
              {scope && parents.length > 0 && ' · '}
              {parents.length > 0 && 'Part of '}
              {parents.map((id, index) => (
                <Fragment key={id}>
                  {index > 0 && ', '}
                  <button
                    type="button"
                    className={`${LINK_CLASS} text-body`}
                    onClick={() => openGuide(id)}
                  >
                    {id}
                  </button>
                </Fragment>
              ))}
            </p>
          )}
          <h3 className="m-0 font-serif text-[19px] leading-[1.3] font-semibold text-main break-words select-text">
            {guide.id}
          </h3>
          {tags.length > 0 && (
            <ul className="m-0 mt-2.5 p-0 list-none flex flex-wrap gap-1.5" aria-label="Tags">
              {tags.map((tag) => (
                <li
                  key={tag}
                  className="border border-border-focus rounded-[3px] px-2 py-0.5 text-xs text-muted"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </header>

        {sections.length > 0 && <Outline sections={sections} onOpen={openGuide} />}

        {otherGuideIds.length > 0 && (
          <Group title="Guides inside">
            <ul className="m-0 p-0 list-none">
              {otherGuideIds.map((id) => (
                <GuideRow key={id} id={id} onOpen={openGuide} />
              ))}
            </ul>
          </Group>
        )}

        {prerequisites.length > 0 && (
          <Group title="Read first">
            <ul className="m-0 p-0 list-none">
              {prerequisites.map((id) => (
                <GuideRow key={id} id={id} onOpen={openGuide} />
              ))}
            </ul>
            {earlier.length > prerequisites.length && (
              <details className="mt-1">
                <summary className="inline-block py-2 text-xs text-muted cursor-pointer underline decoration-border-focus underline-offset-[3px] hover:text-main hover:decoration-current">
                  Show all {earlier.length} guides it builds on
                </summary>
                <ul className="m-0 p-0 list-none">
                  {earlier.map((id) => (
                    <GuideRow key={id} id={id} small onOpen={openGuide} />
                  ))}
                </ul>
              </details>
            )}
          </Group>
        )}
      </div>

      <div className="shrink-0 border-t border-border px-4 pt-3 pb-[calc(12px+var(--corner-space))] flex flex-wrap gap-x-3 gap-y-2">
        {quizItems.length > 0 && (
          <button
            type="button"
            className="btn btn-primary flex-[3] h-9"
            onClick={() => openGuidePractice(studio)}
          >
            {guidePracticeLabel(studio)}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary flex-[2] h-9"
          onClick={() => {
            if (!onMap) return openGuideOnMap(studio);
            layout.setGraphCenterView('reader');
            layout.closeMobileDrawers();
          }}
        >
          {onMap ? 'Open guide' : 'Open map'}
        </button>
        {actionsExtra}
      </div>
    </>
  );
});

export default GuideDetails;
