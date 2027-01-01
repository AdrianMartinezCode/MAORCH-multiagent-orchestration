import { DomainError } from "../../../../core/shared/domain.error.ts";

/** An import wrote fewer lines than it read: the legacy file is kept. */
export class ImportShortfallError extends DomainError {
  readonly kind = "conflict";
}
