import type { Task } from "../../domain/model/task.ts";

export class FailTaskCommand {
  constructor(
    readonly task: Task,
    readonly error: string,
    /** Dismiss the thread's waits and leave its messages: nothing is left to run. */
    readonly keepMessages?: boolean,
    /** The caller has already moved `task` to `failed`: only end it. */
    readonly alreadyFailed?: boolean,
  ) {}
}
