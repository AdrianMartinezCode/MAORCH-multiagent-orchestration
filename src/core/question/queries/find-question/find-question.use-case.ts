import type { Question } from "../../domain/model/question.ts";
import type { FindQuestionPort } from "../../ports/in/find-question.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { FindQuestionQuery } from "./find-question.query.ts";

export class FindQuestionUseCase implements FindQuestionPort {
  constructor(private readonly questions: Pick<QuestionRepository, "get">) {}

  execute({ id }: FindQuestionQuery): Question | null {
    return this.questions.get(id);
  }
}
