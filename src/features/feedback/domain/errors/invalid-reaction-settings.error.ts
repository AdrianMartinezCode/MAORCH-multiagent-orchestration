import { DomainError } from "../../../../core/shared/domain.error.ts";

export class InvalidReactionSettingsError extends DomainError {
  readonly kind = "invalid";
}
