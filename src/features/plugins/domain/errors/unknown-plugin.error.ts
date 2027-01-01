import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Nothing registered answers to what was named. */
export class UnknownPluginError extends DomainError {
  override readonly name = "UnknownPluginError";
  readonly kind = "not_found";
}
