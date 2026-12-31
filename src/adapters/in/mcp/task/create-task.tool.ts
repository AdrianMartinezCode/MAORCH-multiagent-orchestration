import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { taskResponse } from "../../../../core/engine/task-tools/task.response.ts";
import { CreateFollowedTaskCommand } from "../../../../core/subscription/commands/create-followed-task/create-followed-task.command.ts";
import { WaitForTaskQuery } from "../../../../core/task/queries/wait-for-task/wait-for-task.query.ts";
import type {
  FeatureSubscriptions,
  FeatureTasks,
} from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, text, toolSchema } from "../tool-schema.ts";
import { waitSeconds } from "./task.args.ts";

const schema = z.object({
  agent: text("agent").describe(
    "Agent id from list_agents, or team:<id> (the team's lead takes it)",
  ),
  input: text("input").describe(
    "What to do, with everything it needs (markdown)",
  ),
  workspace: text("workspace")
    .optional()
    .describe(
      "Optional: the git repo (path) a Claude agent works in; one of the workspaces list_agents shows, or inside one. Its default when left out",
    ),
  wait_seconds: waitSeconds,
});

export const createTaskTool = {
  name: "create_task",
  description:
    "Hand an agent or a team a task. It runs on the server; this returns its task_id at once (or its result, if it ends within wait_seconds). Follow it with watch_task or check it later with get_task.",
  inputSchema: toolSchema(schema),
  async call(
    deps: {
      tasks: Pick<FeatureTasks, "waitForTask">;
      subscriptions: Pick<FeatureSubscriptions, "createFollowedTask">;
    },
    caller: Caller,
    args: Record<string, unknown>,
    session: string,
  ) {
    const { agent, input, workspace, wait_seconds } = parseArgs(schema, args);
    // The session that asked hears what its task needs (ADR 0118).
    const task = await deps.subscriptions.createFollowedTask.execute(
      new CreateFollowedTaskCommand(
        { caller, session },
        agent,
        input,
        "external",
        workspace,
      ),
    );
    return taskResponse(
      wait_seconds
        ? await deps.tasks.waitForTask.execute(
            new WaitForTaskQuery(caller, task.id, wait_seconds),
          )
        : task,
    );
  },
} satisfies ExternalTool;
