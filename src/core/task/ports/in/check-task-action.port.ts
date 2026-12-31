import type { UseCase } from "../../../shared/use-case.ts";
import type { CheckTaskActionQuery } from "../../queries/check-task-action/check-task-action.query.ts";

/** Why the actor may not take the task action, or null. */
export interface CheckTaskActionPort
  extends UseCase<CheckTaskActionQuery, string | null> {}
