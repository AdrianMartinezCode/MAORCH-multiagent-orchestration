import { DomainError } from "../../../shared/domain.error.ts";

/** Its task ended, so it was dismissed instead of decided (ADR 0093). */
export class ApprovalStaleError extends DomainError {
  readonly kind = "conflict";

  constructor(id: string, why: string) {
    super(`approval ${id} belongs to an ended task (${why}); dismissed`);
  }
}
