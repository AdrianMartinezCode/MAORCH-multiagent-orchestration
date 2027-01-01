import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RateSubtaskCommand } from "../../commands/rate-subtask/rate-subtask.command.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";

export interface RateSubtaskPort
  extends UseCase<RateSubtaskCommand, FeedbackView> {}
