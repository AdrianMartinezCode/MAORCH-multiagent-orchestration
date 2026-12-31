import type { Clock } from "../../../../ports/clock.ts";
import { Task } from "../../domain/model/task.ts";
import { MILESTONES, type TaskEvent } from "../../domain/model/task-event.ts";
import { clampWait } from "../../domain/model/task-wait.ts";
import type { GetTaskPort } from "../../ports/in/get-task.port.ts";
import type { WatchTaskPort } from "../../ports/in/watch-task.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { GetTaskQuery } from "../get-task/get-task.query.ts";
import type { WatchTaskQuery } from "./watch-task.query.ts";

/**
 * Milestones after `afterSeq`, waiting up to `waitSeconds` for one. The cursor
 * moves past skipped events too, so they never come back.
 */
export class WatchTaskUseCase implements WatchTaskPort {
  constructor(
    private readonly getTask: GetTaskPort,
    private readonly tasks: Pick<TaskRepository, "get" | "events">,
    private readonly clock: Pick<Clock, "now" | "sleep">,
    private readonly pollMs = 250,
  ) {}

  async execute({
    caller,
    id,
    afterSeq,
    waitSeconds,
    signal,
  }: WatchTaskQuery): Promise<{
    events: TaskEvent[];
    cursor: number;
    task: Task;
  }> {
    // Only to refuse a task the caller may not read.
    this.getTask.execute(new GetTaskQuery(caller, id, 0));
    const deadline = this.clock.now() + clampWait(waitSeconds, 20) * 1000;
    let cursor = afterSeq ?? 0;
    for (;;) {
      const fresh = this.tasks.events(id, cursor);
      const last = fresh.at(-1);
      if (last) cursor = last.seq;
      const events = fresh.filter((e) => MILESTONES.includes(e.type));
      const task = this.tasks.get(id) as Task;
      if (
        events.length > 0 ||
        Task.isFinal(task.state) ||
        this.clock.now() >= deadline
      ) {
        return { events, cursor, task };
      }
      if (signal?.aborted) return { events, cursor, task };
      await this.clock.sleep(this.pollMs);
    }
  }
}
