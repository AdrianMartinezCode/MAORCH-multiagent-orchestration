// Waits for a task evals made until it is final or its time is over, and then
// cancels it if it is not.
import type { Clock } from "../../../../core/shared/clock.ts";
import { DomainError } from "../../../../core/shared/domain.error.ts";
import { CancelTaskCommand } from "../../../../core/task/commands/cancel-task/cancel-task.command.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import type { CancelTaskPort } from "../../../../core/task/ports/in/cancel-task.port.ts";
import type { WaitForTaskPort } from "../../../../core/task/ports/in/wait-for-task.port.ts";
import { WaitForTaskQuery } from "../../../../core/task/queries/wait-for-task/wait-for-task.query.ts";
import type {
  AwaitEvalTaskPort,
  EvalTaskSnapshot,
} from "../../ports/in/await-eval-task.port.ts";
import type { AwaitEvalTaskCommand } from "./await-eval-task.command.ts";

/** How long one wait on a task lasts before the deadline is looked at again. */
const WAIT_SLICE_SECONDS = 20;

export class AwaitEvalTaskUseCase implements AwaitEvalTaskPort {
  constructor(
    private readonly waitForTask: WaitForTaskPort,
    private readonly cancelTask: CancelTaskPort,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  async execute({
    taskId,
    requestedBy,
    timeoutMs,
  }: AwaitEvalTaskCommand): Promise<EvalTaskSnapshot> {
    const task = await this.waitUntil(
      taskId,
      requestedBy,
      this.clock.now() + timeoutMs,
    );
    const snapshot = {
      state: task.state,
      result: task.result ?? null,
      costUsd: task.costUsd,
      agent: task.agent,
      thread: task.thread,
    };
    if (!Task.isFinal(task.state)) {
      try {
        await this.cancelTask.execute(
          new CancelTaskCommand(requestedBy, taskId),
        );
      } catch (err) {
        if (!(err instanceof DomainError)) throw err;
      }
    }
    return snapshot;
  }

  private async waitUntil(
    taskId: string,
    requestedBy: string,
    deadline: number,
  ): Promise<Task> {
    for (;;) {
      const left = Math.ceil((deadline - this.clock.now()) / 1000);
      const task = await this.waitForTask.execute(
        new WaitForTaskQuery(
          requestedBy,
          taskId,
          Math.max(0, Math.min(WAIT_SLICE_SECONDS, left)),
        ),
      );
      if (Task.isFinal(task.state) || this.clock.now() >= deadline) return task;
    }
  }
}
