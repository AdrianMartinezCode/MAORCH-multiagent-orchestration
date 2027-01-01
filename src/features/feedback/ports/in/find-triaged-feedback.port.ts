import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Feedback } from "../../domain/model/feedback.ts";
import type { FindTriagedFeedbackQuery } from "../../queries/find-triaged-feedback/find-triaged-feedback.query.ts";

/** Throws when the feedback is unknown or another task triages it. */
export interface FindTriagedFeedbackPort
  extends UseCase<FindTriagedFeedbackQuery, Feedback> {}
