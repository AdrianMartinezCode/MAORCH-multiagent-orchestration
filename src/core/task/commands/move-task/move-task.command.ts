import type { TaskOutcome } from "../../domain/model/task.ts";
import type { TaskState } from "../../domain/model/task-state.ts";

export class MoveTaskCommand {
  constructor(
    readonly taskId: string,
    readonly state: TaskState,
    /** `question` is only recorded in the event; the task does not keep it. */
    readonly outcome: TaskOutcome & {
      readonly question?: string;
      /** The question is a quiet one. */
      readonly quiet?: true;
    } = {},
  ) {}
}
