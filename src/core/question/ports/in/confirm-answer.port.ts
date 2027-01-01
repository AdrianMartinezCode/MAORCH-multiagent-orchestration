import type { UseCase } from "../../../shared/use-case.ts";
import type { ConfirmAnswerCommand } from "../../commands/confirm-answer/confirm-answer.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * The human confirmed the proposal made at `proposedAt`: it becomes the answer.
 * A proposal swapped since the page loaded is refused, so the human never
 * confirms an answer they did not see.
 */
export interface ConfirmAnswerPort
  extends UseCase<ConfirmAnswerCommand, { question: Question }> {}
