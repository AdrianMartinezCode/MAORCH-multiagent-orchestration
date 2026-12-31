import { z } from "zod";
import type { Caller } from "../../../../core/domain/caller.ts";
import { taskLineResponse } from "../../../../core/engine/task-tools/task.response.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { ListTasksQuery } from "../../../../core/task/queries/list-tasks/list-tasks.query.ts";
import type {
  FeatureStore,
  FeatureTasks,
} from "../../../../features/feature-deps.ts";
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
      tasks: Pick<FeatureTasks, "listTasks">;
      store: {
        questions: Pick<FeatureStore["questions"], "pending">;
        approvals: Pick<FeatureStore["approvals"], "pending">;
      };
    },
    caller: Caller,
    args: Record<string, unknown>,
  ) {
    const { open_only } = parseArgs(schema, args);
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
        .execute(new ListTasksQuery(caller, false, open_only ?? true))
        .map((task) => {
          const t = taskLineResponse(task);
          const w = waits.get(task.id);
          return w ? { ...t, waits_on_human: w } : t;
        }),
    };
  },
} satisfies ExternalTool;
