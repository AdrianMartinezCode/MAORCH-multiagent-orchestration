import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A shape whose lifetime, status, origin and top task do not go together. */
export class InvalidShapeError extends DomainError {
  readonly kind = "invalid";
}
