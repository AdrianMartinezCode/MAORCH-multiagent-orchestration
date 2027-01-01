import { DomainError } from "../../../shared/domain.error.ts";

export class MatrixTooLargeError extends DomainError {
  readonly kind = "invalid";
}
