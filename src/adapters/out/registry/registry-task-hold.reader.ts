import type { Task } from "../../../core/task/domain/model/task.ts";
import type { TaskHoldReader } from "../../../core/task/ports/out/task-hold.reader.ts";
import { registry } from "../../../features/registry.ts";
import type { FeatureRepositories } from "../../../ports/store/store.ts";

/** Asks each registered feature whether the task waits on something of its own (ADR 0198). */
export class RegistryTaskHoldReader implements TaskHoldReader {
  constructor(private readonly repositories: FeatureRepositories) {}

  isHeld(task: Task): boolean {
    return registry.features.some(
      (f) => f.holdsTask?.(this.repositories, task) ?? false,
    );
  }
}
