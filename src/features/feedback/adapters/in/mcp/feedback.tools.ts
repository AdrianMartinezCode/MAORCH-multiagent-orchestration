// Feedback on `/mcp/external` (ADR 0066, 0126): the tools, what get_task
// shows for a finished task, and what the session is told.

import type { ExternalPart } from "../../../../types.ts";
import { FindTaskFeedbackQuery } from "../../../queries/find-task-feedback/find-task-feedback.query.ts";
import { GIVE_FEEDBACK_EXTERNAL } from "./give-feedback.tool.ts";
import { LIST_FEEDBACK_EXTERNAL } from "./list-feedback.tool.ts";

export const FEEDBACK_EXTERNAL: ExternalPart = {
  tools: [GIVE_FEEDBACK_EXTERNAL, LIST_FEEDBACK_EXTERNAL],
  instructions:
    "When a task you created ends, show the user its result and ask how it went if they have not said. Pass what they say to give_feedback (rating good, mixed or bad, with their comment and, if they give it, the expected result). Feedback is how agents learn: the server's feedback agent turns it into memory notes or changes to the system, each approved by the human. Send source model only when the user asked you to judge it yourself.",
  // A finished task shows the caller's feedback, or how to give it (ADR 0126).
  taskView(deps, caller, id) {
    const found = deps.features.feedback.findTaskFeedback.execute(
      new FindTaskFeedbackQuery(id, caller),
    );
    if (!found) return {};
    return found.given
      ? { feedback: found.given }
      : {
          feedback_hint:
            "Tell the server how this result went with give_feedback, when the user says so.",
        };
  },
  noticeHint: "ask the user how it went, then give_feedback",
};
