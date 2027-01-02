import type { UseCase } from "../../../shared/use-case.ts";
import type { WithdrawTaskQuestionCommand } from "../../commands/withdraw-task-question/withdraw-task-question.command.ts";

/**
 * Takes the quiet question `seq` back: the task is working again, with no
 * message. False when the task does not wait on it.
 */
export interface WithdrawTaskQuestionPort
  extends UseCase<WithdrawTaskQuestionCommand, boolean> {}
