import type { FindAgentPort } from "../../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { CheckAgentFolderPort } from "../../../../../core/gate/ports/in/check-agent-folder.port.ts";
import { CheckAgentFolderQuery } from "../../../../../core/gate/queries/check-agent-folder/check-agent-folder.query.ts";
import { DomainError } from "../../../../../core/shared/domain.error.ts";
import type { ResolveTaskWorkspacePort } from "../../../../../core/task/ports/in/resolve-task-workspace.port.ts";
import { ResolveTaskWorkspaceQuery } from "../../../../../core/task/queries/resolve-task-workspace/resolve-task-workspace.query.ts";
import type { FindMessagePort } from "../../../../../core/message/ports/in/find-message.port.ts";
import { FindMessageQuery } from "../../../../../core/message/queries/find-message/find-message.query.ts";
import type { Clock } from "../../../../../core/shared/clock.ts";
import type { EventPublisher } from "../../../../../core/shared/event.publisher.ts";
import type { IdGenerator } from "../../../../../core/shared/id.generator.ts";
import { ApplyTaskChangesCommand } from "../../../../../core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { Task } from "../../../../../core/task/domain/model/task.ts";
import { newTaskBudget } from "../../../../../core/task/domain/model/task-budget.ts";
import type { TaskOpening } from "../../../../../core/task/domain/model/task-change.ts";
import type { ApplyTaskChangesPort } from "../../../../../core/task/ports/in/apply-task-changes.port.ts";
import type { ListOpenedTasksPort } from "../../../../../core/task/ports/in/list-opened-tasks.port.ts";
import { ListOpenedTasksQuery } from "../../../../../core/task/queries/list-opened-tasks/list-opened-tasks.query.ts";
import type {
  NewOwnerTask,
  NewOwnerTaskGateway,
} from "../../../ports/out/new-owner-task.gateway.ts";

export class CoreNewOwnerTaskGateway implements NewOwnerTaskGateway {
  constructor(
    private readonly findMessage: FindMessagePort,
    private readonly listOpened: ListOpenedTasksPort,
    private readonly findAgent: FindAgentPort,
    private readonly applyTaskChanges: ApplyTaskChangesPort,
    private readonly ids: Pick<IdGenerator, "taskId">,
    private readonly clock: Pick<Clock, "now">,
    private readonly events: Pick<EventPublisher, "publish"> | undefined,
    private readonly resolveWorkspace: ResolveTaskWorkspacePort,
    private readonly checkFolder: CheckAgentFolderPort,
  ) {}

  repo(agent: string, folder: string | undefined) {
    const asked =
      folder ??
      this.findAgent.execute(new FindAgentQuery(agent))?.workspace ??
      undefined;
    if (asked === undefined) {
      return { problem: `\`${agent}\` has no default workspace.` };
    }
    try {
      const found = this.resolveWorkspace.execute(
        new ResolveTaskWorkspaceQuery(agent, asked),
      );
      return { repo: found.workspace ?? asked };
    } catch (e) {
      if (e instanceof DomainError) return { problem: e.message };
      throw e;
    }
  }

  mayWorkIn(agent: string, repo: string): boolean {
    return this.checkFolder.execute(new CheckAgentFolderQuery(agent, repo));
  }

  message(id: string) {
    return this.findMessage.execute(new FindMessageQuery(id));
  }

  openedFrom(thread: string) {
    return this.listOpened.execute(new ListOpenedTasksQuery(thread));
  }

  toBe(ask: Parameters<NewOwnerTaskGateway["toBe"]>[0]): NewOwnerTask {
    const { agent, thread, cause, tainted, workspace } = ask;
    const repo = workspace === undefined ? {} : { workspace };
    const spec = this.findAgent.execute(new FindAgentQuery(agent));
    const budgetUsd = newTaskBudget(spec?.maxBudgetUsd, {});
    const money = budgetUsd === undefined ? {} : { budgetUsd };
    const id = this.ids.taskId();
    const task = Task.create(
      {
        id,
        agent,
        requestedBy: "human",
        // Its words name the run, which does not exist yet.
        input: "A workflow run.",
        replyThread: thread,
        cause,
        ...repo,
        ...money,
        ...(tainted && { tainted: true }),
      },
      new Date(this.clock.now()).toISOString(),
    );
    return {
      task,
      owner: {
        id,
        agent,
        state: task.state,
        thread: task.thread,
        topTask: id,
        requesters: ["human"],
        chain: [id],
        ...repo,
        ...money,
        ...(budgetUsd !== undefined && { leftUsd: budgetUsd }),
        humanBudget: false,
        tainted,
        turns: 0,
      },
    };
  }

  create(task: Task, input: string, opening: () => TaskOpening): () => void {
    const { queued } = this.applyTaskChanges.execute(
      new ApplyTaskChangesCommand([
        {
          op: "create",
          id: task.id,
          agent: task.agent,
          input,
          requestedBy: "human",
          ...(task.replyThread && { replyThread: task.replyThread }),
          ...(task.cause && { cause: task.cause }),
          ...(task.workspace && { workspace: task.workspace }),
          ...(task.budgetUsd !== undefined && { budgetUsd: task.budgetUsd }),
          ...(task.tainted && { tainted: true }),
          opening,
        },
      ]),
    );
    return () => {
      for (const message of queued) {
        this.events?.publish({ type: "message_queued", message });
      }
    };
  }
}
