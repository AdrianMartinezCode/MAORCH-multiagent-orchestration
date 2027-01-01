import type { TaskChange } from "../../domain/model/task-change.ts";

export class ApplyTaskChangesCommand {
  constructor(readonly changes: TaskChange[]) {}
}
