import { DomainError } from "../../../../core/shared/domain.error.ts";

/** What a plugin's manifest says, or would say, is not allowed; the message says what. */
export class BadManifestError extends DomainError {
  override readonly name = "BadManifestError";
  readonly kind = "invalid";
}
