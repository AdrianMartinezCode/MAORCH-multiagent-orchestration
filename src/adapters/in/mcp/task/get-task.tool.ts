import { z } from "zod";
import {
  taskLineResponse,
  taskResponse,
} from "../../../../core/engine/task-tools/task.response.ts";
import type { Question } from "../../../../core/question/domain/model/question.ts";
import { ListPendingQuestionsQuery } from "../../../../core/question/queries/list-pending-questions/list-pending-questions.query.ts";
import type { Caller } from "../../../../core/shared/caller.ts";
import { Task } from "../../../../core/task/domain/model/task.ts";
import { askedQuestion } from "../../../../core/task/domain/model/task-event.ts";
import { GetTaskQuery } from "../../../../core/task/queries/get-task/get-task.query.ts";
import { ListSubtasksQuery } from "../../../../core/task/queries/list-subtasks/list-subtasks.query.ts";
import type { FeatureDeps } from "../../../../features/feature-deps.ts";
import { registry } from "../../../../features/registry.ts";
import type { ExternalTool } from "../../../../features/types.ts";
import { parseArgs, toolSchema } from "../tool-schema.ts";
import { taskId } from "./task.args.ts";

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

/** What the task's agent asks the human, whole: a notice clips it to one line. */
const pendingQuestionResponse = (q: Question) => ({
  question_id: q.id,
  agent: q.agent,
  question: q.question,
  options: q.options,
  multiple: q.multiple,
});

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
    const question = askedQuestion(events);
    const pending = deps.tasks.listPendingQuestions
      .execute(new ListPendingQuestionsQuery())
      .filter((q) => Task.idOf(q.thread) === task.id);
    return {
      ...taskResponse(task),
      ...(task.state === "input-required" &&
        question !== undefined && { question }),
      ...(pending.length > 0 && {
        pending_questions: pending.map(pendingQuestionResponse),
      }),
      // What features show for the task (ADR 0128).
      ...featureTaskView(deps, caller, task.id),
      subtasks: deps.tasks.listSubtasks
        .execute(new ListSubtasksQuery(task.id))
        .map(taskLineResponse),
      events,
    };
  },
} satisfies ExternalTool;
