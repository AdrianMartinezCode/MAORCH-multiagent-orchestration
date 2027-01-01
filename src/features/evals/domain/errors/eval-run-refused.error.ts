import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Why a suite run was not started. */
export class EvalRunRefusedError extends DomainError {
  readonly kind = "invalid";
}
