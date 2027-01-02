import type { UseCase } from "../../../shared/use-case.ts";
import type { WithdrawQuestionCommand } from "../../commands/withdraw-question/withdraw-question.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * Takes a pending quiet question back, inside the caller's transaction: the
 * question closed without an answer, or null when there was none to take back.
 * The caller announces it after the commit, as `question_answered`.
 */
export interface WithdrawQuestionPort
  extends UseCase<WithdrawQuestionCommand, Question | null> {}
