import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";

/** The task of a run's owner, as the engine reads it. */
export type OwnerTask = {
  readonly id: string;
  readonly agent: string;
  readonly state: TaskState;
  readonly thread: string;
  /** The top task of its tree. */
  readonly topTask: string;
  /** Who created it and each task above it: they may cancel its runs. */
  readonly requesters: readonly string[];
  /** Its id and those of the tasks above it. */
  readonly chain: readonly string[];
  /** Its creator gets no notices of it. */
  readonly notifiesCaller?: false;
  readonly workspace?: string;
  readonly budgetUsd?: number;
  /** What of its budget is not spent; absent when it has none. */
  readonly leftUsd?: number;
  /** Its budget was asked for by the human, or by a session that decides approvals. */
  readonly humanBudget: boolean;
  /** Its thread is tainted. */
  readonly tainted: boolean;
  /** Committed turns of its thread, which `turn_limit/1` counts. */
  readonly turns: number;
};

export interface OwnerTaskReader {
  find(taskId: string): OwnerTask | null;
}
