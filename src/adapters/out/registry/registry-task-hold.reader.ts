import type { Task } from "../../../core/task/domain/model/task.ts";
import type { TaskHoldReader } from "../../../core/task/ports/out/task-hold.reader.ts";
import { registry } from "../../../features/registry.ts";
import type { FeatureRepositories } from "../../../features/types.ts";

/** Asks each registered feature whether the task waits on something of its own (ADR 0198). */
export class RegistryTaskHoldReader implements TaskHoldReader {
  constructor(
    private readonly repositories: FeatureRepositories,
    /** A feature that asks about the holds of the others. */
    private readonly except?: string,
  ) {}

  holdReason(task: Task): string | undefined {
    for (const feature of registry.features) {
      if (feature.id === this.except) continue;
      const why = feature.holdsTask?.(this.repositories, task);
      if (why !== undefined) return why;
    }
    return undefined;
  }
}
