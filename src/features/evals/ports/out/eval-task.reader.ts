import type { TrajectoryStep } from "../../domain/model/judge.ts";
import type {
  FactRating,
  TaskCounts,
} from "../../domain/model/scorecard-fact.ts";

export interface EvalTaskReader {
  /**
   * The tool calls of a task's thread with the gate's decision on each, oldest
   * first (the audit rows the Gate view reads, ADR 0153); turn checks are left out.
   */
  trajectory(thread: string): TrajectoryStep[];
  /**
   * The counts of one trial's task: its own, or with every subtask under it
   * when `tree` (a team's trial).
   */
  counts(taskId: string, tree: boolean): TaskCounts;
  /** The task's rating, as the scorecard reads it: the requester's, else the latest. */
  rating(taskId: string): FactRating | null;
  exists(taskId: string): boolean;
  /**
   * Who requested the root of the task's tree; null when the task does not
   * exist. A tree of an eval trial has a requester `evals:<run>`.
   */
  rootRequester(taskId: string): string | null;
}
