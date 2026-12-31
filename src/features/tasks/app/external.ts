// Outside callers' task tools on `/mcp/external` (ADR 0066, 0138): each runs
// the task's use cases as `caller`; core attaches the session's notices.

import { ListAgentsQuery } from "../../../core/agent/queries/list-agents/list-agents.query.ts";
import { subscribe } from "../../../core/app/notices.ts";
import { listTeams } from "../../../core/app/queries/team-list.ts";
import type { TaskServiceDeps } from "../../../core/app/task-service.ts";
import type { Caller } from "../../../core/domain/caller.ts";
import { RefusedError } from "../../../core/shared/refused.error.ts";
import { CancelTaskCommand } from "../../../core/task/commands/cancel-task/cancel-task.command.ts";
import { CreateTaskCommand } from "../../../core/task/commands/create-task/create-task.command.ts";
import { ReplyTaskCommand } from "../../../core/task/commands/reply-task/reply-task.command.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import { shownTask as shown } from "../../../core/task/domain/model/task-view.ts";
import { GetTaskQuery } from "../../../core/task/queries/get-task/get-task.query.ts";
import { ListSubtasksQuery } from "../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import { ListTasksQuery } from "../../../core/task/queries/list-tasks/list-tasks.query.ts";
import { WaitForTaskQuery } from "../../../core/task/queries/wait-for-task/wait-for-task.query.ts";
import { WatchTaskQuery } from "../../../core/task/queries/watch-task/watch-task.query.ts";
import { registry } from "../../registry.ts";
import type { ExternalPart, ExternalTool } from "../../types.ts";
import {
  EXTERNAL_TASK_SPECS,
  type ExternalTaskName,
} from "../domain/external-specs.ts";

const str = (v: unknown, name: string): string => {
  if (typeof v !== "string" || v.trim() === "") {
    throw new RefusedError(`'${name}' must be a non-empty string`, "invalid");
  }
  return v.trim();
};

const num = (v: unknown, name: string): number | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
    throw new RefusedError(`'${name}' must be a number >= 0`, "invalid");
  }
  return v;
};

/** What features show for a task in `get_task` (ADR 0128), merged in load order. */
const featureTaskView = (
  deps: TaskServiceDeps,
  caller: Caller,
  taskId: string,
): Record<string, unknown> =>
  Object.assign(
    {},
    ...registry.externalParts.map(
      (p) => p.taskView?.(deps, caller, taskId) ?? {},
    ),
  );

const CALLS: Record<ExternalTaskName, ExternalTool["call"]> = {
  async list_agents(deps, caller, args) {
    const workspace =
      args.workspace === undefined
        ? undefined
        : str(args.workspace, "workspace");
    const agents = deps.tasks.listAgents.execute(
      new ListAgentsQuery(caller, workspace),
    );
    return {
      agents,
      teams: listTeams(deps.definitions, agents, workspace !== undefined),
    };
  },
  async create_task(deps, caller, args, session) {
    const task = await deps.tasks.createTask.execute(
      new CreateTaskCommand(
        caller,
        str(args.agent, "agent"),
        str(args.input, "input"),
        "external",
        args.workspace === undefined
          ? undefined
          : str(args.workspace, "workspace"),
      ),
    );
    // The session that asked hears what its task needs (ADR 0118).
    subscribe(deps.store, { caller, session }, `task:${task.id}`);
    const waitSeconds = num(args.wait_seconds, "wait_seconds");
    return shown(
      waitSeconds
        ? await deps.tasks.waitForTask.execute(
            new WaitForTaskQuery(caller, task.id, waitSeconds),
          )
        : task,
    );
  },
  async list_tasks(deps, caller, args) {
    const open = args.open_only;
    if (open !== undefined && typeof open !== "boolean") {
      throw new RefusedError("'open_only' must be true or false", "invalid");
    }
    // A pending question or approval in a task's thread: the task waits on
    // the human, which its state alone does not show (ADR 0174).
    const waits = new Map<string, string[]>();
    const add = (thread: string, what: string) => {
      const id = Task.idOf(thread);
      if (id) waits.set(id, [...(waits.get(id) ?? []), what]);
    };
    for (const q of deps.store.questions.pending()) {
      add(q.thread, `question ${q.id}`);
    }
    for (const a of deps.store.approvals.pending()) {
      add(a.thread, `approval ${a.id}`);
    }
    return {
      tasks: deps.tasks.listTasks
        .execute(new ListTasksQuery(caller, false, open ?? true))
        .map((t) => {
          const w = waits.get(t.task_id);
          return w ? { ...t, waits_on_human: w } : t;
        }),
    };
  },
  async get_task(deps, caller, args) {
    const { task, events } = deps.tasks.getTask.execute(
      new GetTaskQuery(caller, str(args.task_id, "task_id")),
    );
    // The question a waiting task asks is in its last state event.
    const asked = events.findLast((e) => e.type === "task.state")?.data
      .question;
    return {
      ...shown(task),
      ...(task.state === "input-required" &&
        typeof asked === "string" && { question: asked }),
      // What features show for the task (ADR 0128).
      ...featureTaskView(deps, caller, task.id),
      subtasks: deps.tasks.listSubtasks.execute(new ListSubtasksQuery(task.id)),
      events,
    };
  },
  async watch_task(deps, caller, args, _session, signal) {
    const afterSeq = num(args.after_seq, "after_seq");
    const waitSeconds = num(args.wait_seconds, "wait_seconds");
    const { task, events, cursor } = await deps.tasks.watchTask.execute(
      new WatchTaskQuery(
        caller,
        str(args.task_id, "task_id"),
        afterSeq,
        waitSeconds,
        signal,
      ),
    );
    return { state: task.state, events, cursor };
  },
  async reply_task(deps, caller, args) {
    return shown(
      await deps.tasks.replyTask.execute(
        new ReplyTaskCommand(
          caller,
          str(args.task_id, "task_id"),
          str(args.message, "message"),
          "external",
        ),
      ),
    );
  },
  async cancel_task(deps, caller, args) {
    return shown(
      await deps.tasks.cancelTask.execute(
        new CancelTaskCommand(caller, str(args.task_id, "task_id"), "external"),
      ),
    );
  },
};

/** The seven task tools, offered to every outside caller, in list order. */
export const TASKS_EXTERNAL: ExternalPart = {
  tools: EXTERNAL_TASK_SPECS.map((spec) => ({
    ...spec,
    call: CALLS[spec.name],
  })),
};
