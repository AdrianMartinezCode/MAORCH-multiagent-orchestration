// The owner's task as the core holds it. A budget counts as the human's when
// its creator asked for one and is the human, or a session that decides
// approvals (semantics.md, "Permissions and limits").
import type { CheckApprovalGrantPort } from "../../../../../core/approval/ports/in/check-approval-grant.port.ts";
import { CheckApprovalGrantQuery } from "../../../../../core/approval/queries/check-approval-grant/check-approval-grant.query.ts";
import type { GetThreadContextPort } from "../../../../../core/message/ports/in/get-thread-context.port.ts";
import { GetThreadContextQuery } from "../../../../../core/message/queries/get-thread-context/get-thread-context.query.ts";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import type { FindTaskChainPort } from "../../../../../core/task/ports/in/find-task-chain.port.ts";
import { FindTaskChainQuery } from "../../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import type {
  OwnerTask,
  OwnerTaskReader,
} from "../../../ports/out/owner-task.reader.ts";

export class CoreOwnerTaskReader implements OwnerTaskReader {
  constructor(
    private readonly findTaskChain: FindTaskChainPort,
    private readonly getThreadContext: GetThreadContextPort,
    private readonly checkApprovalGrant: CheckApprovalGrantPort,
  ) {}

  find(taskId: string): OwnerTask | null {
    const chain = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    const [task] = chain;
    if (!task) return null;
    const { requestedBy, workspace, budgetUsd } = task;
    const leftUsd = Task.ownBudgetLeft(task);
    const decides =
      requestedBy === "human" ||
      (requestedBy.startsWith("external:") &&
        this.checkApprovalGrant.execute(
          new CheckApprovalGrantQuery(requestedBy),
        ));
    const context = this.getThreadContext.execute(
      new GetThreadContextQuery({ thread: task.thread, hops: 0 }),
    );
    return {
      id: task.id,
      agent: task.agent,
      state: task.state,
      thread: task.thread,
      topTask: chain.at(-1)?.id ?? task.id,
      requesters: chain.map((t) => t.requestedBy),
      chain: chain.map((t) => t.id),
      ...(task.notifiesCaller === false && { notifiesCaller: false }),
      ...(workspace && { workspace }),
      ...(budgetUsd !== undefined && { budgetUsd }),
      ...(leftUsd !== undefined && { leftUsd }),
      humanBudget: task.requestedBudgetUsd !== undefined && decides,
      tainted: task.tainted === true || context.tainted === true,
      turns: context.turns ?? 0,
    };
  }
}
