import { DomainError } from "../../../shared/domain.error.ts";

export class ExternalCallerExistsError extends DomainError {
  readonly kind = "conflict";

  constructor(name: string) {
    super(`external:${name} exists; remove it first`);
  }
}
