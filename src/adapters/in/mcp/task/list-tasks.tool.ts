import { z } from "zod";
import { taskLineResponse } from "../../../../core/engine/task-tools/task.response.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import { ListTasksQuery } from "../../../../core/task/queries/list-tasks/list-tasks.query.ts";
import { ListTasksWaitingOnHumanQuery } from "../../../../core/task/queries/list-tasks-waiting-on-human/list-tasks-waiting-on-human.query.ts";
import type { FeatureTasks } from "../../../../features/feature-deps.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";

const schema = z.object({
  open_only: z
    .boolean({ error: "'open_only' must be true or false" })
    .optional()
    .describe("Leave out finished tasks; true by default"),
});

export const listTasksTool = {
  name: "list_tasks",
  description:
    "Your tasks and every task below them (the subtasks agents created for your tasks), newest first. Open ones only, unless open_only is false.",
  inputSchema: toolSchema(schema),
  async call(
    deps: {
      tasks: Pick<FeatureTasks, "listTasks" | "listTasksWaitingOnHuman">;
    },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { open_only } = parseArgs(schema, args);
    const waits = deps.tasks.listTasksWaitingOnHuman.execute(
      new ListTasksWaitingOnHumanQuery(),
    );
    return {
      tasks: deps.tasks.listTasks
        .execute(new ListTasksQuery(caller, false, open_only ?? true))
        .map((task) => {
          const t = taskLineResponse(task);
          const w = waits.get(task.id);
          return w ? { ...t, waits_on_human: w } : t;
        }),
    };
  },
} satisfies ExternalTool;
