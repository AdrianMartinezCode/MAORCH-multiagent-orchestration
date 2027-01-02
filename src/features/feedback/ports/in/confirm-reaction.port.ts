import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ConfirmReactionCommand } from "../../commands/confirm-reaction/confirm-reaction.command.ts";
import type { Feedback } from "../../domain/model/feedback.ts";

export type ConfirmedReaction = {
  /** The reaction as it was before it was confirmed. */
  reaction: Feedback;
  /** What happens next, as `give-feedback` says it. */
  next: string;
};

export interface ConfirmReactionPort
  extends UseCase<ConfirmReactionCommand, Promise<ConfirmedReaction>> {}
