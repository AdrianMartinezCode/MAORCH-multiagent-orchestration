import type { ExternalPart } from "../../../../types.ts";
import { FEEDBACK_STATUSES } from "../../../domain/model/feedback-values.ts";
import { ListFeedbackQuery } from "../../../queries/list-feedback/list-feedback.query.ts";
import { str } from "./feedback.args.ts";

export const LIST_FEEDBACK_EXTERNAL: ExternalPart["tools"][number] = {
  name: "list_feedback",
  description:
    "Feedback you gave, newest first, with its status (noted, new, triaging, applied, handed-off, dismissed), what was done about it and its triage task.",
  inputSchema: {
    type: "object",
    properties: {
      task_id: {
        type: "string",
        description: "Only feedback on this task",
      },
      status: { type: "string", enum: [...FEEDBACK_STATUSES] },
    },
  },
  async call(deps, caller, args) {
    return {
      feedback: deps.features.feedback.listFeedback.execute(
        new ListFeedbackQuery(caller, {
          ...(args.task_id !== undefined && {
            taskId: str(args.task_id, "task_id"),
          }),
          ...(args.status !== undefined && { status: args.status }),
        }),
      ),
    };
  },
};
