import { DomainError } from "../../../shared/domain.error.ts";

export class InvalidExternalNameError extends DomainError {
  readonly kind = "invalid";

  constructor(name: string) {
    super(`bad name '${name}': lowercase letters, digits and -, up to 32`);
  }
}
