import type { Question } from "../../domain/model/question.ts";
import type { ListPendingQuestionsPort } from "../../ports/in/list-pending-questions.port.ts";
import type { QuestionRepository } from "../../ports/out/question.repository.ts";
import type { ListPendingQuestionsQuery } from "./list-pending-questions.query.ts";

export class ListPendingQuestionsUseCase implements ListPendingQuestionsPort {
  constructor(
    private readonly questions: Pick<QuestionRepository, "pending">,
  ) {}

  execute(_query: ListPendingQuestionsQuery): Question[] {
    return this.questions.pending();
  }
}
