import type { NewQuestion } from "../../domain/model/question.ts";

export class AskQuestionsCommand {
  constructor(readonly questions: readonly NewQuestion[]) {}
}
