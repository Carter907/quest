import type { curriculum, practice, quiz, quizzes } from '../models';
import { getQuizStats } from './quizTree';

function computePercent(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed * 100) / total);
}

export interface CurriculumProgressInputs {
  allItems: quiz.QuizItemDTO[];
  standaloneQuizzes: quizzes.StandaloneQuizSummaryDTO[];
  practiceHistory: Record<string, practice.PracticeRecordDTO>;
  quizHistory: Record<string, practice.QuizPracticeRecordDTO>;
  curriculumChecks: Record<string, boolean>;
}

export function hydrateCurriculumDetail(
  raw: curriculum.CurriculumDetailDTO,
  inputs: CurriculumProgressInputs
): curriculum.CurriculumDetailDTO {
  const { allItems, standaloneQuizzes, practiceHistory, quizHistory, curriculumChecks } = inputs;

  // Group guide items by guide_id for fast mastery lookups
  const itemsByGuide = new Map<string, quiz.QuizItemDTO[]>();
  for (const it of allItems) {
    if (!it.guide_id) continue;
    const list = itemsByGuide.get(it.guide_id);
    if (list) {
      list.push(it);
    } else {
      itemsByGuide.set(it.guide_id, [it]);
    }
  }

  const quizzesById = new Map(standaloneQuizzes.map((q) => [q.id, q]));

  let trackCompleted = 0;
  let trackTotal = 0;
  let plannedGuidesTotal = 0;
  let plannedQuizzesTotal = 0;

  const units: curriculum.CurriculumUnitDTO[] = (raw.units || []).map((u) => {
    let completed = 0;
    let total = 0;
    let readingsCompleted = 0;
    let readingsTotal = 0;
    let projectsCompleted = 0;
    let projectsTotal = 0;
    let criteriaCompleted = 0;
    let criteriaTotal = 0;
    let quizzesCompleted = 0;
    let quizzesTotal = 0;
    let guidesAvailable = 0;
    let guidesPlanned = 0;
    let quizzesAvailable = 0;
    let quizzesPlanned = 0;

    // 1. Guides
    const guides: curriculum.CurriculumGuideRefDTO[] = (u.guides || []).map((g) => {
      const manualDone = Boolean(curriculumChecks[g.check_key]);
      if (g.status === 'available') {
        guidesAvailable++;
        const gItems = itemsByGuide.get(g.id) || [];
        let attempted = 0;
        let mastered = 0;
        for (const it of gItems) {
          const rec = practiceHistory[it.id];
          if (rec) {
            if (rec.attempts > 0) attempted++;
            if (rec.last_correct) mastered++;
          }
        }
        return {
          ...g,
          item_count: gItems.length || g.item_count,
          attempted_count: attempted,
          mastered_count: mastered,
          completed: manualDone
        };
      }
      guidesPlanned++;
      plannedGuidesTotal++;
      return {
        ...g,
        completed: manualDone
      };
    });

    // 2. Quizzes
    const quizzes: curriculum.CurriculumQuizRefDTO[] = (u.quizzes || []).map((q) => {
      const manualDone = Boolean(curriculumChecks[q.check_key]);
      const threshold =
        q.mastery_threshold > 0 && q.mastery_threshold <= 1 ? q.mastery_threshold : 0.8;

      if (q.status === 'available') {
        quizzesAvailable++;
        const current = quizzesById.get(q.id) ?? q;
        const itemCount = current.item_count;
        const { attempted, correct: mastered } = getQuizStats(current, quizHistory);
        const masteryRatio = itemCount > 0 ? mastered / itemCount : 0;
        const autoCompleted = itemCount > 0 && masteryRatio >= threshold;
        const isCompleted = autoCompleted || manualDone;

        if (!q.optional) {
          quizzesTotal++;
          total++;
          if (isCompleted) {
            quizzesCompleted++;
            completed++;
          }
        }

        return {
          ...q,
          item_count: itemCount,
          mastery_threshold: threshold,
          attempted_count: attempted,
          mastered_count: mastered,
          mastery_ratio: masteryRatio,
          auto_completed: autoCompleted,
          manual_completed: manualDone,
          completed: isCompleted
        };
      }

      quizzesPlanned++;
      plannedQuizzesTotal++;
      return {
        ...q,
        mastery_threshold: threshold,
        manual_completed: manualDone,
        completed: manualDone
      };
    });

    // 3. Readings
    const readings: curriculum.CurriculumReadingDTO[] = (u.readings || []).map((r) => {
      const done = Boolean(curriculumChecks[r.check_key]);
      if (!r.optional) {
        readingsTotal++;
        total++;
        if (done) {
          readingsCompleted++;
          completed++;
        }
      }
      return { ...r, completed: done };
    });

    // 4. Projects
    const projects: curriculum.CurriculumProjectDTO[] = (u.projects || []).map((p) => {
      const done = Boolean(curriculumChecks[p.check_key]);
      if (!p.optional) {
        projectsTotal++;
        total++;
        if (done) {
          projectsCompleted++;
          completed++;
        }
      }
      return { ...p, completed: done };
    });

    // 5. Done Criteria
    const doneCriteria: curriculum.CurriculumCriterionDTO[] = (u.done_criteria || []).map((c) => {
      const done = Boolean(curriculumChecks[c.check_key]);
      criteriaTotal++;
      total++;
      if (done) {
        criteriaCompleted++;
        completed++;
      }
      return { ...c, completed: done };
    });

    trackCompleted += completed;
    trackTotal += total;

    return {
      ...u,
      topics: u.topics || [],
      guides,
      quizzes,
      readings,
      projects,
      materials: u.materials || [],
      done_criteria: doneCriteria,
      progress: {
        completed,
        total,
        percent: computePercent(completed, total),
        readings_completed: readingsCompleted,
        readings_total: readingsTotal,
        projects_completed: projectsCompleted,
        projects_total: projectsTotal,
        criteria_completed: criteriaCompleted,
        criteria_total: criteriaTotal,
        quizzes_completed: quizzesCompleted,
        quizzes_total: quizzesTotal,
        guides_available: guidesAvailable,
        guides_planned: guidesPlanned,
        quizzes_available: quizzesAvailable,
        quizzes_planned: quizzesPlanned
      }
    };
  });

  // 6. Track-level Signoff Checklist
  let signoffCompleted = 0;
  const signoffChecklist: curriculum.CurriculumCriterionDTO[] = (raw.signoff_checklist || []).map(
    (s) => {
      const done = Boolean(curriculumChecks[s.check_key]);
      if (done) signoffCompleted++;
      return { ...s, completed: done };
    }
  );

  trackCompleted += signoffCompleted;
  trackTotal += signoffChecklist.length;

  return {
    ...raw,
    tags: raw.tags || [],
    resources: {
      primary_spine: raw.resources?.primary_spine || [],
      triage: raw.resources?.triage || []
    },
    units,
    signoff_checklist: signoffChecklist,
    progress: {
      completed: trackCompleted,
      total: trackTotal,
      percent: computePercent(trackCompleted, trackTotal),
      signoff_completed: signoffCompleted,
      signoff_total: signoffChecklist.length,
      planned_guides: plannedGuidesTotal,
      planned_quizzes: plannedQuizzesTotal
    }
  };
}
