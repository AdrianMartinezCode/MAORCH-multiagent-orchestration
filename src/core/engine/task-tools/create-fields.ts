import type { AgentId, TeamId } from "../../agent/domain/model/agent-id.ts";
import type { FindAgentPort } from "../../agent/ports/in/find-agent.port.ts";
import { FindAgentQuery } from "../../agent/queries/find-agent/find-agent.query.ts";
import type { TaskFacts } from "../../gate/domain/model/gate-input.ts";
import { Task } from "../../task/domain/model/task.ts";
import { newTaskBudget } from "../../task/domain/model/task-budget.ts";
import type { TaskChange } from "../../task/domain/model/task-change.ts";

/** A task to create, but for its id. */
export type CreateFields = Omit<
  Extract<TaskChange, { op: "create" }>,
  "op" | "id"
>;

/** What an allowed `create_task` of an agent in `thread` creates. */
export function createFields(
  task: { agent: AgentId; input: string; workspace?: string },
  from: {
    agent: AgentId;
    thread: string;
    /** The message the creator is answering. */
    cause: string | undefined;
    team: TeamId | undefined;
    facts: TaskFacts;
  },
  findAgent: FindAgentPort,
): CreateFields {
  const parent = Task.idOf(from.thread);
  const to = findAgent.execute(new FindAgentQuery(task.agent));
  const budgetUsd = newTaskBudget(to?.maxBudgetUsd, from.facts);
  return {
    agent: task.agent,
    input: task.input,
    requestedBy: from.agent,
    ...(parent && { parentTaskId: parent }),
    ...(budgetUsd !== undefined && { budgetUsd }),
    ...(task.workspace && { workspace: task.workspace }),
    ...(from.team && { team: from.team }),
    replyThread: from.thread,
    ...(from.cause && { cause: from.cause }),
  };
}
