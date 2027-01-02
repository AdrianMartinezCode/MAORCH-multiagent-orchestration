import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckTaskActionQuery } from "../../queries/check-task-action/check-task-action.query.ts";

/** Throws a `DomainError` when the actor may not take the task action. */
export interface CheckTaskActionPort
  extends UseCase<CheckTaskActionQuery, void> {}
