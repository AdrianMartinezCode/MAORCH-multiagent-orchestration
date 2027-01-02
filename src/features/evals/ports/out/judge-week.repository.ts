import type { JudgeWeek } from "../../domain/model/judge-week.ts";

/** The weeks the weekly judging has finished (`eval_judge_weeks`, ADR 0227). */
export interface JudgeWeekRepository {
  find(week: string): JudgeWeek | null;
  /** The newest finished week. */
  latest(): JudgeWeek | null;
  /** Writes a finished week; one already written stays as it is. */
  add(week: JudgeWeek): void;
}
