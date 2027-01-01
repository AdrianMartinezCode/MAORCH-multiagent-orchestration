import { DomainError } from "../../../../core/shared/domain.error.ts";

export class PlanNotFoundError extends DomainError {
  override readonly name = "PlanNotFoundError";
  readonly kind = "not_found";

  constructor(taskId: string) {
    super(`no plan yet for task ${taskId}; use set_plan`);
  }
}
