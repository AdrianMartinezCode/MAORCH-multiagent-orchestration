// The person agrees with a rating read from their reaction, so it is given
// again as their own, by the same giver (ADR 0172): the row keeps its id and
// its quote and becomes source `user`.

import { FeedbackNotFoundError } from "../../domain/errors/feedback-not-found.error.ts";
import { NotAReactionError } from "../../domain/errors/not-a-reaction.error.ts";
import type {
  ConfirmedReaction,
  ConfirmReactionPort,
} from "../../ports/in/confirm-reaction.port.ts";
import type { GiveFeedbackPort } from "../../ports/in/give-feedback.port.ts";
import type { FeedbackRepository } from "../../ports/out/feedback.repository.ts";
import { GiveFeedbackCommand } from "../give-feedback/give-feedback.command.ts";
import type { ConfirmReactionCommand } from "./confirm-reaction.command.ts";

export class ConfirmReactionUseCase implements ConfirmReactionPort {
  constructor(
    private readonly feedback: Pick<FeedbackRepository, "get">,
    private readonly giveFeedback: GiveFeedbackPort,
  ) {}

  async execute({
    feedbackId,
  }: ConfirmReactionCommand): Promise<ConfirmedReaction> {
    const f = this.feedback.get(feedbackId);
    if (!f) throw new FeedbackNotFoundError(feedbackId);
    if (f.source !== "reaction") {
      throw new NotAReactionError(feedbackId, f.source);
    }
    const { next } = await this.giveFeedback.execute(
      new GiveFeedbackCommand(f.givenBy, f.taskId, {
        rating: f.rating,
        ...(f.comment && { comment: f.comment }),
        ...(f.quote && { quote: f.quote }),
        source: "user",
        // A good rating with a lesson is not a request: the lesson stays in
        // the comment for the weekly review. A mixed or bad one is triaged.
        ...(f.rating === "good" && { noTriage: true }),
      }),
    );
    return { reaction: f, next };
  }
}
