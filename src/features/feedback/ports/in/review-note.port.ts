import type { AgentId } from "../../../../core/agent/domain/model/agent-id.ts";
import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ReviewNoteCommand } from "../../commands/review-note/review-note.command.ts";
import type { ReviewVerdict } from "../../domain/model/feedback.ts";

export type NoteReviewOutcome =
  /** Nothing to say: the human is asked. */
  | { answer: "none" }
  | { answer: "refused"; text: string }
  /** The note has a one-shot grant: the gate decides again. */
  | { answer: "granted" }
  /** The human is asked and sees the review on the card. */
  | {
      answer: "unsure";
      review: { by: AgentId; verdict: ReviewVerdict; reason: string };
    };

export interface ReviewNotePort
  extends UseCase<ReviewNoteCommand, Promise<NoteReviewOutcome>> {}
