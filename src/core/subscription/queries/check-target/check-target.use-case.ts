import type { CheckAgentExistsPort } from "../../../agent/ports/in/check-agent-exists.port.ts";
import { CheckAgentExistsQuery } from "../../../agent/queries/check-agent-exists/check-agent-exists.query.ts";
import type { Caller } from "../../../domain/caller.ts";
import { Task } from "../../../task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../task/queries/find-task-chain/find-task-chain.query.ts";
import { TargetAgentNotFoundError } from "../../domain/errors/target-agent-not-found.error.ts";
import { TargetTaskNotFoundError } from "../../domain/errors/target-task-not-found.error.ts";
import { UnfollowableThreadError } from "../../domain/errors/unfollowable-thread.error.ts";
import { Subscription } from "../../domain/model/subscription.ts";
import type { CheckTargetPort } from "../../ports/in/check-target.port.ts";
import type { CheckTargetQuery } from "./check-target.query.ts";

/**
 * Checks and normalizes a target: `task:<id>` (or a bare `t_…`) the caller
 * may read, `agent:<id>` that exists, or `thread:task:<id>` of such a task.
 */
export class CheckTargetUseCase implements CheckTargetPort {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly checkAgentExists: CheckAgentExistsPort,
  ) {}

  execute({ caller, target: raw }: CheckTargetQuery): string {
    const { target, kind, id } = Subscription.parseTarget(raw);
    if (kind === "task") this.readable(caller, id);
    if (
      kind === "agent" &&
      !this.checkAgentExists.execute(new CheckAgentExistsQuery(id))
    ) {
      throw new TargetAgentNotFoundError(id);
    }
    if (kind === "thread") {
      const taskId = Task.idOf(id);
      if (!taskId) throw new UnfollowableThreadError();
      this.readable(caller, taskId);
    }
    return target;
  }

  private readable(caller: Caller, taskId: string): void {
    const chain = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    if (!Subscription.mayRead(caller, chain)) {
      throw new TargetTaskNotFoundError(taskId);
    }
  }
}
