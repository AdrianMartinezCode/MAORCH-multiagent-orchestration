import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { ViewFeedbackQuery } from "../../queries/view-feedback/view-feedback.query.ts";

export interface ViewFeedbackPort
  extends UseCase<ViewFeedbackQuery, FeedbackView> {}
