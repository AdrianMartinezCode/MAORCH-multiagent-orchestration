import type { UseCase } from "../../../shared/use-case.ts";
import type { Question } from "../../domain/model/question.ts";
import type { FindQuestionQuery } from "../../queries/find-question/find-question.query.ts";

/** A question by id, pending or not: how a quiet one's answer is read. */
export interface FindQuestionPort
  extends UseCase<FindQuestionQuery, Question | null> {}
