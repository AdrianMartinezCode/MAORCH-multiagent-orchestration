import { DomainError } from "../../../../core/shared/domain.error.ts";

/** The id or the repo is registered already; the message says which. */
export class DuplicatePluginError extends DomainError {
  override readonly name = "DuplicatePluginError";
  readonly kind = "conflict";
}
