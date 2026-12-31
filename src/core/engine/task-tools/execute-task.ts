import type { FeatureAction } from "../../../features/types.ts";
import { FindAgentQuery } from "../../agent/queries/find-agent/find-agent.query.ts";
import { Task } from "../../task/domain/model/task.ts";
import { newTaskBudget } from "../../task/domain/model/task-budget.ts";
import { replyVia } from "../../task/domain/model/task-relation.ts";
import { FindTaskChainQuery } from "../../task/queries/find-task-chain/find-task-chain.query.ts";
import { ListLatestTaskEventsQuery } from "../../task/queries/list-latest-task-events/list-latest-task-events.query.ts";
import { ListSubtasksQuery } from "../../task/queries/list-subtasks/list-subtasks.query.ts";
import { ListTasksQuery } from "../../task/queries/list-tasks/list-tasks.query.ts";
import type { ChainContext, ChainState } from "../tool-call/interceptor.ts";
import { taskLineResponse, taskResponse } from "./task.response.ts";
import { asTask } from "./task-action.ts";

/**
 * The effect of an allowed task tool call: changes are queued as task ops the
 * turn's commit applies; reads answer at once (ADR 0065, 0090).
 */
export function executeTask(
  action: FeatureAction,
  ctx: ChainContext,
  state: Readonly<Pick<ChainState, "team" | "facts">>,
): string {
  const { spec, trigger } = ctx;
  const { team, facts } = state;
  const via = team ? ` (team ${team})` : "";
  const task = asTask(action);
  switch (task.kind) {
    case "create_task": {
      const id = ctx.ids.taskId();
      const parent = Task.idOf(trigger.thread);
      const to = ctx.agents.find.execute(new FindAgentQuery(task.agent));
      const budgetUsd = newTaskBudget(to?.maxBudgetUsd, facts ?? {});
      ctx.taskOps.push({
        op: "create",
        id,
        agent: task.agent,
        input: task.input,
        requestedBy: spec.id,
        ...(parent && { parentTaskId: parent }),
        ...(budgetUsd !== undefined && { budgetUsd }),
        ...(task.workspace && { workspace: task.workspace }),
        ...(team && { team }),
        replyThread: trigger.thread,
        cause: trigger.id,
      });
      return `created task ${id} for ${task.agent}${via}; end your turn, the result arrives as a message`;
    }
    case "update_task": {
      const taskId = Task.idOf(trigger.thread) as string;
      ctx.taskOps.push({
        op: "update",
        taskId,
        state: task.state,
        message: task.message,
      });
      return `task ${taskId} becomes ${task.state} when your turn ends`;
    }
    case "reply_task": {
      const chain = ctx.tasks.findTaskChain.execute(
        new FindTaskChainQuery(task.taskId),
      );
      const via = replyVia(chain, spec.id);
      ctx.taskOps.push({
        op: "reply",
        taskId: task.taskId,
        from: spec.id,
        message: task.message,
        cause: trigger.id,
        ...(via && { via }),
      });
      return `replied to task ${task.taskId}`;
    }
    case "cancel_task":
      ctx.taskOps.push({
        op: "cancel",
        taskId: task.taskId,
        by: spec.id,
        thread: trigger.thread,
      });
      return `task ${task.taskId} is canceled when your turn ends`;
    // Reads answer at once; they change nothing (ADR 0090).
    case "get_task": {
      const [found] = ctx.tasks.findTaskChain.execute(
        new FindTaskChainQuery(task.taskId),
      );
      // `prepare` already stopped a read of a missing task with this text.
      if (!found) return `error: no task ${task.taskId}`;
      const events = ctx.tasks.listLatestTaskEvents.execute(
        new ListLatestTaskEventsQuery(found.id, 10),
      );
      const view = {
        ...taskResponse(found),
        subtasks: ctx.tasks.listSubtasks
          .execute(new ListSubtasksQuery(found.id))
          .map(taskLineResponse),
        events,
      };
      return JSON.stringify(view);
    }
    case "list_tasks": {
      const tasks = ctx.tasks.listTasks.execute(
        new ListTasksQuery(spec.id, task.all, task.open),
      );
      return JSON.stringify({ tasks: tasks.map(taskLineResponse) });
    }
  }
}
