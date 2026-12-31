import type { UseCase } from "../../../shared/use-case.ts";
import type { AskQuestionsCommand } from "../../commands/ask-questions/ask-questions.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * Stores what a turn asked and returns it, in order. Runs inside the caller's
 * transaction and publishes nothing: the caller announces them after its commit.
 */
export interface AskQuestionsPort
  extends UseCase<AskQuestionsCommand, Question[]> {}
