import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { TaskState } from "../../../../core/task/domain/model/task-state.ts";
import type { AwaitEvalTaskCommand } from "../../commands/await-eval-task/await-eval-task.command.ts";

/** The task as it stood when the wait ended, before any cancel. */
export type EvalTaskSnapshot = {
  state: TaskState;
  result: string | null;
  costUsd: number;
  agent: string;
  thread: string;
};

export interface AwaitEvalTaskPort
  extends UseCase<AwaitEvalTaskCommand, Promise<EvalTaskSnapshot>> {}
