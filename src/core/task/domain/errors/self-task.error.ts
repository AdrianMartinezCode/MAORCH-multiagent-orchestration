import { DomainError } from "../../../shared/domain.error.ts";

/** A task handed to oneself. */
export class SelfTaskError extends DomainError {
  readonly kind = "invalid";

  constructor() {
    super("an agent cannot hand a task to itself");
  }
}
