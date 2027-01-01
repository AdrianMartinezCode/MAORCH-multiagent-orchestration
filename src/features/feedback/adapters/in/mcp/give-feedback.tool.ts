import { taskResponse } from "../../../../../core/engine/task-tools/task.response.ts";
import { SubscribeCommand } from "../../../../../core/subscription/commands/subscribe/subscribe.command.ts";
import type { ExternalPart } from "../../../../types.ts";
import { GiveFeedbackCommand } from "../../../commands/give-feedback/give-feedback.command.ts";
import { CATEGORIES, RATINGS } from "../../../domain/model/feedback-values.ts";
import { str, taskId } from "./feedback.args.ts";

export const GIVE_FEEDBACK_EXTERNAL: ExternalPart["tools"][number] = {
  name: "give_feedback",
  description:
    "Say how the result of a finished task went (yours or one below it). A plain good rating is only recorded. Anything else is triaged by the server's feedback agent in a task you follow: it may propose a lesson for the rated agent's memory (the rated agent reviews each note; the human decides when it is unsure) or hand a change to the system on (built, reviewed and shipped only with approval). Sending it again for the same task replaces your earlier feedback.",
  inputSchema: {
    type: "object",
    properties: {
      task_id: taskId,
      rating: {
        type: "string",
        enum: [...RATINGS],
        description: "good, mixed or bad",
      },
      categories: {
        type: "array",
        items: { type: "string", enum: [...CATEGORIES] },
        description: "Optional labels for what went well or wrong",
      },
      comment: {
        type: "string",
        description:
          "What was good or wrong and what should change, in the user's words where you have them",
      },
      expected: {
        type: "string",
        description: "Optional: what the right result would have been",
      },
      source: {
        type: "string",
        enum: ["user", "model"],
        description:
          "user (default): the person using you judged it; model: you judged it yourself",
      },
    },
    required: ["task_id", "rating"],
  },
  async call(deps, caller, args, session) {
    const out = await deps.features.feedback.giveFeedback.execute(
      new GiveFeedbackCommand(caller, str(args.task_id, "task_id"), {
        rating: args.rating,
        categories: args.categories,
        comment: args.comment,
        expected: args.expected,
        source: args.source,
      }),
    );
    // The giver hears how its feedback is triaged (ADR 0118, 0126).
    if (out.triageTask)
      deps.subscriptions.subscribe.execute(
        new SubscribeCommand({ caller, session }, `task:${out.triageTask.id}`),
      );
    return {
      feedback: out.feedback,
      next: out.next,
      ...(out.triageTask && { triage_task: taskResponse(out.triageTask) }),
    };
  },
};
