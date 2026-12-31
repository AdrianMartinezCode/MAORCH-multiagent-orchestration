import type { UseCase } from "../../../shared/use-case.ts";
import type { Question } from "../../domain/model/question.ts";
import type { ListPendingQuestionsQuery } from "../../queries/list-pending-questions/list-pending-questions.query.ts";

/** Oldest first. */
export interface ListPendingQuestionsPort
  extends UseCase<ListPendingQuestionsQuery, Question[]> {}
