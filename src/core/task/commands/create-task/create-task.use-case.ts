import type { Definitions } from "../../../../ports/definitions.ts";
import type { Ids } from "../../../../ports/ids.ts";
import type { ResolveTaskTargetPort } from "../../../agent/ports/in/resolve-task-target.port.ts";
import { ResolveTaskTargetQuery } from "../../../agent/queries/resolve-task-target/resolve-task-target.query.ts";
import { AuthorizeActionCommand } from "../../../gate/commands/authorize-action/authorize-action.command.ts";
import type { AuthorizeActionPort } from "../../../gate/ports/in/authorize-action.port.ts";
import { InvalidTaskError } from "../../domain/errors/invalid-task.error.ts";
import type { Task } from "../../domain/model/task.ts";
import { newTaskBudget } from "../../domain/model/task-budget.ts";
import type { ChangeTasksPort } from "../../ports/in/change-tasks.port.ts";
import type { CheckTaskActionPort } from "../../ports/in/check-task-action.port.ts";
import type { CreateTaskPort } from "../../ports/in/create-task.port.ts";
import type { FindDelegationFactsPort } from "../../ports/in/find-delegation-facts.port.ts";
import type { ResolveTaskWorkspacePort } from "../../ports/in/resolve-task-workspace.port.ts";
import type { TaskRepository } from "../../ports/out/task.repository.ts";
import { CheckTaskActionQuery } from "../../queries/check-task-action/check-task-action.query.ts";
import { FindDelegationFactsQuery } from "../../queries/find-delegation-facts/find-delegation-facts.query.ts";
import { ResolveTaskWorkspaceQuery } from "../../queries/resolve-task-workspace/resolve-task-workspace.query.ts";
import { ChangeTasksCommand } from "../change-tasks/change-tasks.command.ts";
import type { CreateTaskCommand } from "./create-task.command.ts";

/** A new task from a caller outside a turn (ADR 0066). */
export class CreateTaskUseCase implements CreateTaskPort {
  constructor(
    private readonly resolveTaskTarget: ResolveTaskTargetPort,
    private readonly checkTaskAction: CheckTaskActionPort,
    private readonly definitions: Definitions,
    /** Normalises the folder a new task names (ADR 0073). */
    private readonly resolveTaskWorkspace: ResolveTaskWorkspacePort,
    private readonly findDelegationFacts: FindDelegationFactsPort,
    private readonly authorizeAction: AuthorizeActionPort,
    private readonly ids: Pick<Ids, "taskId">,
    private readonly changeTasks: ChangeTasksPort,
    private readonly tasks: Pick<TaskRepository, "get">,
  ) {}

  async execute(command: CreateTaskCommand): Promise<Task> {
    const { caller, input, origin } = command;
    if (!input.trim()) throw new InvalidTaskError("input is empty");
    const { agent, team } = this.resolveTaskTarget.execute(
      new ResolveTaskTargetQuery(command.agent),
    );
    const wrong = this.checkTaskAction.execute(
      new CheckTaskActionQuery({ kind: "create_task", agent, input }, caller),
    );
    if (wrong) throw new InvalidTaskError(wrong);
    const ws = this.resolveTaskWorkspace.execute(
      new ResolveTaskWorkspaceQuery(agent, command.workspace),
    );
    if ("error" in ws) throw new InvalidTaskError(ws.error);
    const action = { kind: "create_task" as const, agent, input, ...ws };
    const facts = this.findDelegationFacts.execute(
      new FindDelegationFactsQuery(caller),
    );
    await this.authorizeAction.execute(
      new AuthorizeActionCommand(caller, action, origin, facts, team),
    );
    const id = this.ids.taskId();
    const capped = newTaskBudget(
      this.definitions.spec(agent)?.maxBudgetUsd,
      facts,
    );
    const budgetUsd =
      command.budgetUsd === undefined
        ? capped
        : Math.min(capped ?? command.budgetUsd, command.budgetUsd);
    this.changeTasks.execute(
      new ChangeTasksCommand([
        {
          op: "create",
          id,
          agent,
          input,
          requestedBy: caller,
          ...(budgetUsd !== undefined && { budgetUsd }),
          ...(action.workspace && { workspace: action.workspace }),
          ...(team && { team }),
        },
      ]),
    );
    return this.tasks.get(id) as Task;
  }
}
