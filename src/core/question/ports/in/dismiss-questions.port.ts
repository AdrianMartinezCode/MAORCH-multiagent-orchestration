import type { UseCase } from "../../../shared/use-case.ts";
import type { DismissQuestionsCommand } from "../../commands/dismiss-questions/dismiss-questions.command.ts";
import type { Question } from "../../domain/model/question.ts";

/**
 * Dismisses the thread's pending questions and returns them as dismissed,
 * oldest first. Publishes nothing: the caller announces them after its commit.
 */
export interface DismissQuestionsPort
  extends UseCase<DismissQuestionsCommand, Question[]> {}
