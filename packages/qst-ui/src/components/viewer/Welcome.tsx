import { observer } from 'mobx-react-lite';
import { describeGuides, describeSubjects, joinNames, pluralize } from '../../stores/viewer/graphSummary';
import { KNOWLEDGE_GRAPH_HELP, QUEST_URL } from '../../stores/viewer/helpLinks';
import { useViewer } from './useViewer';
import GuideContents from './GuideContents';
import HelpAnchor from './HelpAnchor';
import SourceList from './SourceList';

/** Introduces the graph: what it covers, how big it is and where to begin. */
const Welcome = observer(function Welcome() {
  const studio = useViewer();
  const { graph, practiceProgress, questionCount, resumeGuideId, startGuideId } = studio;
  if (!graph) return null;

  const subjects = studio.manifest?.graph.subjects ?? [];
  const authors = studio.manifest?.graph.authors ?? [];
  const license = studio.manifest?.graph.license;

  const quizCount = studio.quiz.standaloneQuizzes.length;
  const curriculumCount = studio.curriculum.curriculums.length;
  const counts = [
    describeGuides(graph),
    questionCount > 0 && pluralize(questionCount, 'practice question'),
    quizCount > 0 && pluralize(quizCount, 'quiz', 'quizzes'),
    curriculumCount > 0 && pluralize(curriculumCount, 'curriculum')
  ].filter(Boolean);

  return (
    <main className="flex-1 min-h-0 overflow-y-auto bg-primary">
      <div className="max-w-[576px] mx-auto px-4 pt-10 sm:pt-16 pb-[calc(40px+var(--corner-space))] sm:pb-[calc(64px+var(--corner-space))]">
        {studio.options.libraryUrl && (
          <a
            href={studio.options.libraryUrl}
            className="inline-block mb-4 text-xs text-muted underline decoration-border underline-offset-[3px] hover:text-main hover:decoration-border-focus"
          >
            All graphs
          </a>
        )}
        <h1 className="m-0 font-serif text-[28px] sm:text-[32px] leading-[1.25] font-semibold tracking-[-0.015em] text-main">
          {graph.title}
        </h1>
        {graph.description && (
          <p className="mt-3 mb-0 font-serif text-[16px] sm:text-[17px] leading-[1.6] text-body">
            {graph.description}
          </p>
        )}
        {subjects.length > 0 && (
          <p className="mt-4 mb-0 text-xs leading-[1.6] text-muted wrap-anywhere">
            {describeSubjects(subjects)}
          </p>
        )}
        {(authors.length > 0 || license) && (
          <p className="mt-4 mb-0 text-xs leading-[1.6] text-muted wrap-anywhere">
            {authors.length > 0 && `By ${joinNames(authors)}`}
            {authors.length > 0 && license && ' · '}
            {license?.url ? (
              <HelpAnchor
                href={license.url}
                className="inline-flex gap-1 underline decoration-border underline-offset-[3px] hover:text-main hover:decoration-border-focus"
              >
                {license.name}
              </HelpAnchor>
            ) : (
              license?.name
            )}
          </p>
        )}
        <p className="mt-4 mb-0 text-xs leading-[1.6] text-muted">
          {/* Lines break between counts, not inside them. */}
          {counts.map((count) => String(count).replaceAll(' ', '\u00a0')).join(' · ')}
        </p>
        {practiceProgress.attempted > 0 && (
          <p className="mt-1 mb-0 text-xs leading-[1.6] text-muted">
            {practiceProgress.correct} of {practiceProgress.total} practice questions correct
          </p>
        )}
        <HelpAnchor
          href={KNOWLEDGE_GRAPH_HELP.url}
          className="mt-1 inline-flex gap-1 text-xs leading-[1.6] text-muted underline decoration-border underline-offset-[3px] hover:text-main hover:decoration-border-focus"
        >
          New to knowledge graphs?
        </HelpAnchor>
        {startGuideId && (
          <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              className="btn btn-primary max-w-full"
              onClick={() => studio.openGuide(resumeGuideId || startGuideId)}
            >
              <span className="truncate leading-normal">
                {resumeGuideId ? `Continue: ${resumeGuideId}` : `Start with ${startGuideId}`}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => studio.openGraphView('map')}
            >
              View map
            </button>
          </div>
        )}
        <GuideContents />
        <SourceList sources={studio.manifest?.graph.sources ?? []} />
        {studio.options.creditQuest && (
          <p className="mt-10 mb-0">
            <HelpAnchor
              href={QUEST_URL}
              className="inline-flex gap-1 text-xs leading-[1.6] text-muted underline decoration-border underline-offset-[3px] hover:text-main hover:decoration-border-focus"
            >
              Made with Quest
            </HelpAnchor>
          </p>
        )}
      </div>
    </main>
  );
});

export default Welcome;
