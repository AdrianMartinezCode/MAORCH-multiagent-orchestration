// The task feed: the milestone lines a caller reads about its tasks.
import type { Caller } from "../../../shared/caller.ts";
import type { Task } from "../../domain/model/task.ts";
import { milestoneLine } from "../../domain/model/task-milestone.ts";
import { taskRelation } from "../../domain/model/task-relation.ts";
import type { ReadTaskFeedPort } from "../../ports/in/read-task-feed.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import type { ReadTaskFeedQuery } from "./read-task-feed.query.ts";

export class ReadTaskFeedUseCase implements ReadTaskFeedPort {
  constructor(
    private readonly tasks: Pick<
      TaskRepository,
      "eventsSince" | "get" | "chain"
    >,
  ) {}

  execute({ caller, cursor }: ReadTaskFeedQuery): {
    lines: string[];
    cursor: number;
  } {
    const events = this.tasks.eventsSince(cursor);
    const lines: string[] = [];
    const tasks = new Map<string, Task | null>();
    for (const e of events) {
      if (!tasks.has(e.taskId)) {
        const task = this.tasks.get(e.taskId);
        tasks.set(e.taskId, task && this.concerns(caller, task) ? task : null);
      }
      const task = tasks.get(e.taskId);
      const line = task && milestoneLine(task, e);
      if (line) lines.push(line);
    }
    return { lines, cursor: events.at(-1)?.cursor ?? cursor };
  }

  /** Whether `caller` created the task or one above it. */
  private concerns(caller: Caller, task: Task): boolean {
    return taskRelation(this.tasks.chain(task.id), caller) !== "other";
  }
}
