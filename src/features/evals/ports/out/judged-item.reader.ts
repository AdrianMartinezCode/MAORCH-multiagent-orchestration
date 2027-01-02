import type {
  EvalResult,
  RealJudgeRow,
} from "../../domain/model/eval-result.ts";
import type {
  JudgedItem,
  SampleCandidate,
} from "../../domain/model/judged-item.ts";

export interface JudgedItemReader {
  /**
   * The latest judge row of each task, rubric, rubric version and model
   * (`eval_results` where the grader is `judge:<rubric>@<sha>`), oldest first.
   */
  items(filter: { rubric?: string; taskId?: string }): JudgedItem[];
  /**
   * Completed tasks created at or after `since`, oldest first, that the weekly
   * sampler may judge: none requested by an eval run, none of `eval-judge`.
   * `target` is an agent id or `team:<id>`.
   */
  candidates(since: string, target?: string): SampleCandidate[];
  /**
   * The latest pass or fail row of this grader (`judge:<rubric>@<sha>`) on this
   * task, by this model, for a result with this hash; null when none. An
   * `unknown` row is never a hit.
   */
  cachedVerdict(
    grader: string,
    taskId: string,
    judgeModel: string,
    resultHash: string,
  ): EvalResult | null;
  /** Every judge row of a real task, oldest first. */
  realRows(): RealJudgeRow[];
}
