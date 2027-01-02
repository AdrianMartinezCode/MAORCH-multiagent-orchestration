import type { Task } from "../../domain/model/task.ts";

export class NotifyTaskCallerCommand {
  constructor(
    readonly task: Task,
    readonly question?: string,
    /** Replaces the usual text (the first-timeout notice, ADR 0116). */
    readonly body?: string,
  ) {}
}
