import { DomainError } from "../../../../core/shared/domain.error.ts";

/** The task has no branch in the checkout to land. */
export class MissingLandingBranchError extends DomainError {
  override readonly name = "MissingLandingBranchError";
  readonly kind = "invalid";
}
