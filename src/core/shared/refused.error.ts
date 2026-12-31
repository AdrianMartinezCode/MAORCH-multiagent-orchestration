import { DomainError, type ErrorKind } from "./domain.error.ts";

/**
 * A refusal without an error class of its own, for code whose entity is not
 * migrated yet (ADR 0206). Migrated code throws an error of its own domain.
 */
export class RefusedError extends DomainError {
  constructor(
    message: string,
    readonly kind: ErrorKind,
  ) {
    super(message);
  }
}
