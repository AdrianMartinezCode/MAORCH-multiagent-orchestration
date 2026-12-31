import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import {
  taskLineResponse,
  taskResponse,
} from "../../../../core/engine/task-tools/task.response.ts";
import { GetTaskQuery } from "../../../../core/task/queries/get-task/get-task.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import type { FeatureDeps } from "../../../../features/feature-deps.ts";
import { registry } from "../../../../features/registry.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { taskId } from "./task-args.ts";

const schema = z.object({ task_id: taskId });

/** What features show for a task in `get_task` (ADR 0128), merged in load order. */
const featureTaskView = (
  deps: FeatureDeps,
  caller: Caller,
  id: string,
): Record<string, unknown> =>
  Object.assign(
    {},
    ...registry.externalParts.map((p) => p.taskView?.(deps, caller, id) ?? {}),
  );

export const getTaskTool = {
  name: "get_task",
  description:
    "A task's state, result or error, cost, its subtasks, and its last events. Works on your tasks and any task below them.",
  inputSchema: toolSchema(schema),
  // All of `FeatureDeps`: every feature's `taskView` takes it.
  async call(deps: FeatureDeps, caller: Caller, args: Record<string, unknown>) {
    const { task_id } = parseArgs(schema, args);
    const { task, events } = deps.tasks.getTask.execute(
      new GetTaskQuery(caller, task_id),
    );
    // The question a waiting task asks is in its last state event.
    const asked = events.findLast((e) => e.type === "task.state")?.data
      .question;
    return {
      ...taskResponse(task),
      ...(task.state === "input-required" &&
        typeof asked === "string" && { question: asked }),
      // What features show for the task (ADR 0128).
      ...featureTaskView(deps, caller, task.id),
      subtasks: deps.tasks.listSubtasks
        .execute(new ListSubtasksQuery(task.id))
        .map(taskLineResponse),
      events,
    };
  },
} satisfies ExternalTool;
