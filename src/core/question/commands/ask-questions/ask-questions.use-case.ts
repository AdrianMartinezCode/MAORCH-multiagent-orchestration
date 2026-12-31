import type { Clock } from "../../../../ports/clock.ts";
import { Question } from "../../domain/model/question.ts";
import type { AskQuestionsPort } from "../../ports/in/ask-questions.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { AskQuestionsCommand } from "./ask-questions.command.ts";

/** Runs inside the caller's transaction. */
export class AskQuestionsUseCase implements AskQuestionsPort {
  constructor(
    private readonly questions: Pick<QuestionRepository, "insert">,
    private readonly clock: Pick<Clock, "now">,
  ) {}

  execute({ questions }: AskQuestionsCommand): Question[] {
    return questions.map((fields) => {
      const at = new Date(this.clock.now()).toISOString();
      const question = Question.create(fields, at);
      this.questions.insert(question);
      return question;
    });
  }
}
