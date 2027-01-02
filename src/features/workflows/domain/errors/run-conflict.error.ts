import { DomainError } from "../../../../core/shared/domain.error.ts";

/** What the store of runs holds does not allow the write, so nothing changed. */
export class RunConflictError extends DomainError {
  override readonly name = "RunConflictError";
  readonly kind = "conflict";
}
