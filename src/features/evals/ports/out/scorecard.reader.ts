import type {
  SampledGrade,
  ScorecardFact,
  ScorecardScope,
} from "../../domain/model/scorecard-fact.ts";

export interface ScorecardReader {
  /**
   * The scored tasks of `scope`, oldest first, created at or after `since`
   * when given. A task in `eval_results` is left out, and a team's tree with
   * it. `evalTasks` is `evalTaskIds()` when the caller has it already.
   */
  facts(
    scope: ScorecardScope,
    since?: string,
    evalTasks?: readonly string[],
  ): ScorecardFact[];
  /** Every task of an eval run, with all tasks below it: the ones no scorecard counts. */
  evalTaskIds(): string[];
  /**
   * The latest judge row of each real task, dimension, rubric version and model
   * (rows of no run), for the tasks of `scope` created at or after `since`.
   */
  sampledGrades(scope: ScorecardScope, since?: string): SampledGrade[];
}
