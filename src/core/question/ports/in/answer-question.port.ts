import type { Message } from "../../../message/domain/model/message.ts";
import type { UseCase } from "../../../shared/use-case.ts";
import type { AnswerQuestionCommand } from "../../commands/answer-question/answer-question.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * Marks the question answered and sends the answer to the agent, in one
 * transaction; events follow the commit. A quiet question sends no message.
 * Only the human's entry points get it: an outside session gets
 * `RelayAnswerPort`.
 */
export interface AnswerQuestionPort
  extends UseCase<
    AnswerQuestionCommand,
    { question: Question; message?: Message }
  > {}
