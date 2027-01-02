import type { UseCase } from "../../../shared/use-case.ts";
import type { QuietQuestion } from "../../domain/model/task-event.ts";
import type { FindQuietQuestionQuery } from "../../queries/find-quiet-question/find-quiet-question.query.ts";

/** The last quiet question of a task and its reply, or null. */
export interface FindQuietQuestionPort
  extends UseCase<FindQuietQuestionQuery, QuietQuestion | null> {}
