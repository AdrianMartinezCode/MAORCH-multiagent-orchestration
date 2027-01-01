import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ResolveFeedbackCommand } from "../../commands/resolve-feedback/resolve-feedback.command.ts";
import type { Feedback } from "../../domain/model/feedback.ts";

export interface ResolveFeedbackPort
  extends UseCase<ResolveFeedbackCommand, Feedback> {}
