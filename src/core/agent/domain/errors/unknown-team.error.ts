import { DomainError } from "../../../shared/domain.error.ts";

/** A `team:<id>` address that names no team that loads. */
export class UnknownTeamError extends DomainError {
  readonly kind = "invalid";
}
