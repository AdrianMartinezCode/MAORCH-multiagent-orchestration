import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { FindTaskFeedbackQuery } from "../../queries/find-task-feedback/find-task-feedback.query.ts";

/** Null when the task shows nothing about feedback; `given` null when the caller gave none. */
export interface FindTaskFeedbackPort
  extends UseCase<
    FindTaskFeedbackQuery,
    { given: FeedbackView | null } | null
  > {}
