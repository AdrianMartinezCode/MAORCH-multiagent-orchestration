import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { taskResponse } from "../../../../core/engine/task-tools/task.response.ts";
import { ReplyTaskCommand } from "../../../../core/task/commands/reply-task/reply-task.command.ts";
import type { FeatureTasks } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, text, toolSchema } from "../tool-schema.ts";
import { taskId } from "./task.args.ts";

const schema = z.object({
  task_id: taskId,
  message: text("message").describe("The answer (markdown)"),
});

export const replyTaskTool = {
  name: "reply_task",
  description:
    "Answer the question of a waiting task you created or that sits below one you created.",
  inputSchema: toolSchema(schema),
  async call(
    deps: { tasks: Pick<FeatureTasks, "replyTask"> },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { task_id, message } = parseArgs(schema, args);
    return taskResponse(
      await deps.tasks.replyTask.execute(
        new ReplyTaskCommand(caller, task_id, message, "external"),
      ),
    );
  },
} satisfies ExternalTool;
