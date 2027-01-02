import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskHoldReader } from "../../../src/core/task/ports/out/task-hold.reader.ts";

export class FakeTaskHoldReader implements TaskHoldReader {
  readonly held = new Set<string>();

  holdReason(task: Task): string | undefined {
    return this.held.has(task.id) ? "waiting on a probe" : undefined;
  }
}
