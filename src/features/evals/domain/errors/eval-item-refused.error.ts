import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Why the item a judge task names cannot be read. */
export class EvalItemRefusedError extends DomainError {
  readonly kind = "invalid";
}
