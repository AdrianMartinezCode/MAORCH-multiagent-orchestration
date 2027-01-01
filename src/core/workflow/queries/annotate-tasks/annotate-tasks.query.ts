import type { Task } from "../../../task/domain/model/task.ts";

export class AnnotateTasksQuery {
  constructor(readonly tasks: readonly Task[]) {}
}
