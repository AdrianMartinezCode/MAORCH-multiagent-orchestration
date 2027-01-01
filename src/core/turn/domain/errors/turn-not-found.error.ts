import { DomainError } from "../../../shared/domain.error.ts";

/** The message is not a committed turn of the agent asked about. */
export class TurnNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor() {
    super("no such turn of this agent");
  }
}
