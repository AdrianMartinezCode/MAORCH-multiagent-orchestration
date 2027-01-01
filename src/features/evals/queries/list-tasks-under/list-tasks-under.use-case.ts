// Walks the tree under a task, level by level, leaving out judges and labellers.
import type { FindAgentPort } from "../../../../core/agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../../../core/agent/queries/find-agent/find-agent.query.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { ListSubtasksPort } from "../../../../core/task/ports/in/list-subtasks.port.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { isLabeller, JUDGE_AGENT } from "../../domain/model/eval-item.ts";
import type { ListTasksUnderPort } from "../../ports/in/list-tasks-under.port.ts";
import { ListTasksUnderQuery } from "./list-tasks-under.query.ts";

export class ListTasksUnderUseCase implements ListTasksUnderPort {
  constructor(
    private readonly listSubtasks: ListSubtasksPort,
    private readonly findAgent: FindAgentPort,
  ) {}

  execute({ taskId }: ListTasksUnderQuery): Task[] {
    return this.listSubtasks
      .execute(new ListSubtasksQuery(taskId))
      .filter(
        ({ agent }) =>
          agent !== JUDGE_AGENT &&
          !isLabeller(agent, this.findAgent.execute(new FindAgentQuery(agent))),
      )
      .flatMap((t) => [t, ...this.execute(new ListTasksUnderQuery(t.id))]);
  }
}
