import { DomainError } from "../../../shared/domain.error.ts";

/** A workspace a task cannot have (ADR 0073), with the workspace's own reason. */
export class WorkspaceRefusedError extends DomainError {
  readonly kind = "invalid";

  constructor(why: string) {
    super(why);
  }
}
