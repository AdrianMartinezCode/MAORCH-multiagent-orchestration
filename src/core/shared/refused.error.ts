import { DomainError, type ErrorKind } from "./domain.error.ts";

/**
 * What an MCP tool throws when it refuses its arguments, or a name it does not
 * know. Core code throws an error of its own domain.
 */
export class RefusedError extends DomainError {
  constructor(
    message: string,
    readonly kind: ErrorKind,
  ) {
    super(message);
  }
}
