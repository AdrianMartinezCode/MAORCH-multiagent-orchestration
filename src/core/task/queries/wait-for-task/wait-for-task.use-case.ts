import type { Clock } from "../../../../ports/clock.ts";
import { Task } from "../../domain/model/task.ts";
import { clampWait } from "../../domain/model/task-wait.ts";
import type { GetTaskPort } from "../../ports/in/get-task.port.ts";
import type { WaitForTaskPort } from "../../ports/in/wait-for-task.port.ts";
import { GetTaskQuery } from "../get-task/get-task.query.ts";
import type { WaitForTaskQuery } from "./wait-for-task.query.ts";

/** Waits up to `waitSeconds` for the task to reach a final state; returns it either way. */
export class WaitForTaskUseCase implements WaitForTaskPort {
  constructor(
    private readonly getTask: GetTaskPort,
    private readonly clock: Pick<Clock, "now" | "sleep">,
    private readonly pollMs = 250,
  ) {}

  async execute({ caller, id, waitSeconds }: WaitForTaskQuery): Promise<Task> {
    const deadline = this.clock.now() + clampWait(waitSeconds, 0) * 1000;
    for (;;) {
      const { task } = this.getTask.execute(new GetTaskQuery(caller, id, 0));
      if (Task.isFinal(task.state) || this.clock.now() >= deadline) return task;
      await this.clock.sleep(this.pollMs);
    }
  }
}
