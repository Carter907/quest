import type { practice, quiz } from '@qst/ui/models';

export interface PracticeProgress {
  total: number;
  attempted: number;
  /** Questions whose latest answer was right. */
  correct: number;
}

export function summarizePractice(
  items: quiz.QuizItemDTO[],
  history: Record<string, practice.PracticeRecordDTO>
): PracticeProgress {
  const records = items.map((item) => history[item.id]);
  return {
    total: items.length,
    attempted: records.filter((record) => record?.attempts > 0).length,
    correct: records.filter((record) => record?.last_correct).length
  };
}
