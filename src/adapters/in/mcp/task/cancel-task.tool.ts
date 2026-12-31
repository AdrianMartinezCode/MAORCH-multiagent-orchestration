import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { taskResponse } from "../../../../core/engine/task-tools/task.response.ts";
import { CancelTaskCommand } from "../../../../core/task/commands/cancel-task/cancel-task.command.ts";
import type { FeatureTasks } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { taskId } from "./task-args.ts";

const schema = z.object({ task_id: taskId });

export const cancelTaskTool = {
  name: "cancel_task",
  description:
    "Stop a task you created, or any task below one; every task below it stops too.",
  inputSchema: toolSchema(schema),
  async call(
    deps: { tasks: Pick<FeatureTasks, "cancelTask"> },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { task_id } = parseArgs(schema, args);
    return taskResponse(
      await deps.tasks.cancelTask.execute(
        new CancelTaskCommand(caller, task_id, "external"),
      ),
    );
  },
} satisfies ExternalTool;
