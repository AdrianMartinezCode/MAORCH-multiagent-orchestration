import { DomainError } from "../../../shared/domain.error.ts";

export class ExternalCallerNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(name: string) {
    super(`no external:${name}`);
  }
}
