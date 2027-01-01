import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";
import type { ListFeedbackQuery } from "../../queries/list-feedback/list-feedback.query.ts";

export interface ListFeedbackPort
  extends UseCase<ListFeedbackQuery, FeedbackView[]> {}
