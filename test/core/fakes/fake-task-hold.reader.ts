import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskHoldReader } from "../../../src/core/task/ports/out/task-hold.reader.ts";

export class FakeTaskHoldReader implements TaskHoldReader {
  readonly held = new Set<string>();

  isHeld(task: Task): boolean {
    return this.held.has(task.id);
  }
}
