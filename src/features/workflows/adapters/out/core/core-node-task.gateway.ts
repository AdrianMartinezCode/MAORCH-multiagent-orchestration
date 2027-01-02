// The tasks of agent nodes, over the core's own check and changes, so that a
// node's task is what the owner's `create_task` would make.
import type { CheckTaskCreationPort } from "../../../../../core/engine/check-task-creation/check-task-creation.port.ts";
import { CheckTaskCreationQuery } from "../../../../../core/engine/check-task-creation/check-task-creation.query.ts";
import type { CreateFields } from "../../../../../core/engine/task-tools/create-fields.ts";
import { AnnounceEndedThreadsCommand } from "../../../../../core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../../../core/message/ports/in/announce-ended-threads.port.ts";
import type { GetThreadContextPort } from "../../../../../core/message/ports/in/get-thread-context.port.ts";
import { GetThreadContextQuery } from "../../../../../core/message/queries/get-thread-context/get-thread-context.query.ts";
import type { Caller } from "../../../../../core/shared/caller.ts";
import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../../core/shared/id.generator.ts";
import { ApplyTaskChangesCommand } from "../../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import type { TaskChange } from "../../../../../core/task/domain/model/task-change.ts";
import { askedQuestion } from "../../../../../core/task/domain/model/task-event.ts";
import type { ApplyTaskChangesPort } from "../../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { FindTaskChainPort } from "../../../../../core/task/ports/in/find-task-chain.port.ts";
import type { ListTaskEventsOfTypePort } from "../../../../../core/task/ports/in/list-task-events-of-type.port.ts";
import type { TaskHoldReader } from "../../../../../core/task/ports/out/task-hold.reader.ts";
import { FindTaskChainQuery } from "../../../../../core/task/queries/find-task-chain/find-task-chain.query.ts";
import { ListTaskEventsOfTypeQuery } from "../../../../../core/task/queries/list-task-events-of-type/list-task-events-of-type.query.ts";
import type {
  Announce,
  NewNodeTask,
  NodeTaskAsk,
  NodeTaskCheck,
  NodeTaskGateway,
  NodeTaskState,
} from "../../../ports/out/node-task.gateway.ts";

export class CoreNodeTaskGateway implements NodeTaskGateway {
  constructor(
    private readonly checkTaskCreation: CheckTaskCreationPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly announceEndedThreads: AnnounceEndedThreadsPort,
    private readonly findTaskChain: FindTaskChainPort,
    private readonly listTaskEventsOfType: ListTaskEventsOfTypePort,
    private readonly getThreadContext: GetThreadContextPort,
    private readonly ids: Pick<IdGenerator, "taskId">,
    private readonly events: Pick<EventPublisher, "publish"> | undefined,
    /** The holds of every feature but this one. */
    private readonly otherHolds?: TaskHoldReader,
  ) {}

  async check(ask: NodeTaskAsk): Promise<NodeTaskCheck> {
    const answer = await this.checkTaskCreation.execute(
      new CheckTaskCreationQuery(
        ask.owner,
        ask.ownerTask,
        ask.to,
        ask.input,
        undefined,
        ask.opens,
      ),
    );
    if (answer.decision === "allow") {
      const { budgetUsd } = answer.task;
      return {
        decision: "allow",
        ...(budgetUsd !== undefined && { budgetUsd }),
        draft: answer.task,
      };
    }
    const { reason, rule } = answer;
    if (answer.decision === "ask") {
      return { decision: "ask", reason, rule, draft: answer.task };
    }
    return { decision: answer.passes ? "wait" : "never", reason, rule };
  }

  create({ draft, budgetUsd, effort, tainted }: NewNodeTask) {
    const fields = draft as CreateFields;
    const taskId = this.ids.taskId();
    const limits = [fields.budgetUsd, budgetUsd].filter(
      (n): n is number => n !== undefined,
    );
    const announce = this.apply({
      op: "create",
      id: taskId,
      ...fields,
      ...(limits.length > 0 && { budgetUsd: Math.min(...limits) }),
      ...(effort && { effort }),
      notifiesCaller: false,
      ...(tainted && { tainted: true }),
    });
    return { taskId, announce };
  }

  cancel(taskId: string, by: string, reason: string): Announce {
    return this.apply({ op: "cancel", taskId, by: by as Caller, reason });
  }

  taint(taskId: string): Announce {
    return this.apply({ op: "taint", taskId });
  }

  state(taskId: string): NodeTaskState | null {
    const [task] = this.findTaskChain.execute(new FindTaskChainQuery(taskId));
    if (!task) return null;
    const { state, result, error, costUsd, thread } = task;
    const question =
      state === "input-required"
        ? askedQuestion(
            this.listTaskEventsOfType.execute(
              new ListTaskEventsOfTypeQuery(taskId, "task.state"),
            ),
          )
        : undefined;
    const context = this.getThreadContext.execute(
      new GetThreadContextQuery({ thread, hops: 0 }),
    );
    return {
      state,
      ...(result !== undefined && { result }),
      ...(error !== undefined && { error }),
      ...(question !== undefined && { question }),
      costUsd,
      tainted: task.tainted === true || context.tainted === true,
      agent: task.agent,
      thread,
      ...(task.budgetUsd !== undefined && { budgetUsd: task.budgetUsd }),
      spent: Task.overBudget(task),
      heldElsewhere: this.otherHolds?.holdReason(task) !== undefined,
    };
  }

  private apply(change: TaskChange): Announce {
    const { queued, cancelled } = this.applyTaskChanges.execute(
      new ApplyTaskChangesCommand([change]),
    );
    return () => {
      this.announceEndedThreads.execute(
        new AnnounceEndedThreadsCommand(cancelled),
      );
      for (const message of queued) {
        this.events?.publish({ type: "message_queued", message });
      }
    };
  }
}
