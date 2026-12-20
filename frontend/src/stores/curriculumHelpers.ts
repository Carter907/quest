import type { curriculum } from '../../wailsjs/go/models';

export type CurriculumStageId = 'learn' | 'practice' | 'verify';

export interface StageTabMeta {
  id: CurriculumStageId;
  label: string;
  completed: number;
  total: number;
  isComplete: boolean;
}

export interface PartitionedItems<T> {
  active: T[];
  planned: T[];
}

export function partitionByPlanned<T extends { status?: string }>(items: T[]): PartitionedItems<T> {
  const active: T[] = [];
  const planned: T[] = [];
  for (const item of items) {
    if (item.status === 'planned') {
      planned.push(item);
    } else {
      active.push(item);
    }
  }
  return { active, planned };
}

export function getUnitStages(unit: curriculum.CurriculumUnitDTO): StageTabMeta[] {
  const stages: StageTabMeta[] = [];

  const hasLearn =
    unit.topics.length > 0 ||
    unit.guides.length > 0 ||
    unit.readings.length > 0 ||
    unit.materials.length > 0;

  if (hasLearn) {
    const activeGuides = unit.guides.filter((g) => g.status !== 'planned');
    const guidesCompleted = activeGuides.filter((g) => g.completed).length;
    const learnCompleted = guidesCompleted + (unit.progress?.readings_completed || 0);
    const learnTotal = activeGuides.length + (unit.progress?.readings_total || 0);
    stages.push({
      id: 'learn',
      label: 'Learn',
      completed: learnCompleted,
      total: learnTotal,
      isComplete: learnTotal > 0 && learnCompleted >= learnTotal
    });
  }

  const hasPractice = unit.quizzes.length > 0 || unit.projects.length > 0;
  if (hasPractice) {
    const practiceCompleted =
      (unit.progress?.quizzes_completed || 0) + (unit.progress?.projects_completed || 0);
    const practiceTotal =
      (unit.progress?.quizzes_total || 0) + (unit.progress?.projects_total || 0);
    stages.push({
      id: 'practice',
      label: 'Practice',
      completed: practiceCompleted,
      total: practiceTotal,
      isComplete: practiceTotal > 0 && practiceCompleted >= practiceTotal
    });
  }

  const hasVerify = unit.done_criteria.length > 0;
  if (hasVerify) {
    const verifyCompleted = unit.progress?.criteria_completed || 0;
    const verifyTotal = unit.progress?.criteria_total || 0;
    stages.push({
      id: 'verify',
      label: 'Verify',
      completed: verifyCompleted,
      total: verifyTotal,
      isComplete: verifyTotal > 0 && verifyCompleted >= verifyTotal
    });
  }

  return stages;
}
