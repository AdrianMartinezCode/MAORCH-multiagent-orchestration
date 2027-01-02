import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { Task } from "../../../../core/task/domain/model/task.ts";
import type { GiveFeedbackCommand } from "../../commands/give-feedback/give-feedback.command.ts";
import type { FeedbackView } from "../../domain/model/feedback-view.ts";

export type GivenFeedback = {
  feedback: FeedbackView;
  /** What happens next, in one sentence for the giver. */
  next: string;
  /** The triage task, which the giver follows like its own. */
  triageTask?: Task;
};

export interface GiveFeedbackPort
  extends UseCase<GiveFeedbackCommand, Promise<GivenFeedback>> {}
