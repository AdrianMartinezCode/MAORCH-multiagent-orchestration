import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { WatchTaskQuery } from "../../../../core/task/queries/watch-task/watch-task.query.ts";
import type { FeatureTasks } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { atLeastZero, taskId, waitSeconds } from "./task-args.ts";

const schema = z.object({
  task_id: taskId,
  after_seq: atLeastZero("after_seq")
    .optional()
    .describe("The last cursor; 0 first"),
  wait_seconds: waitSeconds,
});

export const watchTaskTool = {
  name: "watch_task",
  description:
    "Milestones of a task after a cursor (state changes, subagents, runs), waiting up to wait_seconds for one. Pass the returned cursor as after_seq next time.",
  inputSchema: toolSchema(schema),
  async call(
    deps: { tasks: Pick<FeatureTasks, "watchTask"> },
    caller: Caller,
    args: Record<string, unknown>,
    _session: string,
    signal?: AbortSignal,
  ) {
    // A wrong number is reported before a wrong task_id, unlike the listed order.
    parseArgs(schema.omit({ task_id: true }), args);
    const { task_id, after_seq, wait_seconds } = parseArgs(schema, args);
    const { task, events, cursor } = await deps.tasks.watchTask.execute(
      new WatchTaskQuery(caller, task_id, after_seq, wait_seconds, signal),
    );
    return { state: task.state, events, cursor };
  },
} satisfies ExternalTool;
