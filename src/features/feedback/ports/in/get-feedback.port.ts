import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { GetFeedbackQuery } from "../../queries/get-feedback/get-feedback.query.ts";

export interface GetFeedbackPort
  extends UseCase<GetFeedbackQuery, FeedbackView | null> {}
