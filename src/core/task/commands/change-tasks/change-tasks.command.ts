import type { TaskChange } from "../../domain/model/task-change.ts";

export class ChangeTasksCommand {
  constructor(readonly changes: TaskChange[]) {}
}
