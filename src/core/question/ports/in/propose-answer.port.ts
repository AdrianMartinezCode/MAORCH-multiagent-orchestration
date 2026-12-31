import type { UseCase } from "../../../shared/use-case.ts";
import type { ProposeAnswerCommand } from "../../commands/propose-answer/propose-answer.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * Stores the answer as the caller's proposal on a question of a live task in its
 * trees (the scope of `decide_approval`). The question stays pending and
 * nothing is sent; a new proposal replaces the old one.
 */
export interface ProposeAnswerPort
  extends UseCase<
    ProposeAnswerCommand,
    { question: Question; taskId: string }
  > {}
