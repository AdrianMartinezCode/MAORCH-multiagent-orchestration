// `feedbackView` for the callers that hold a store (ADR 0126).

import type { Repositories } from "../../../ports/store/store.ts";
import type { Feedback } from "../domain/model/feedback.ts";
import {
  type FeedbackView,
  feedbackView as viewOf,
} from "../domain/model/feedback-view.ts";

export {
  type FeedbackView,
  feedbackLine,
} from "../domain/model/feedback-view.ts";

export function feedbackView(
  store: Pick<Repositories, "tasks">,
  f: Feedback,
): FeedbackView {
  return viewOf(
    f,
    f.triageTaskId ? store.tasks.get(f.triageTaskId) : undefined,
  );
}
