import { DomainError } from "../../../../core/shared/domain.error.ts";

/** The agent that should label does not load. */
export class NoLabellerError extends DomainError {
  readonly kind = "not_found";

  constructor(agent: string) {
    super(`no agent ${agent} to label`);
  }
}
