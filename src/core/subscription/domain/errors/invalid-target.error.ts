import { DomainError } from "../../../shared/domain.error.ts";

export class InvalidTargetError extends DomainError {
  readonly kind = "invalid";

  constructor(raw: string) {
    super(`bad target '${raw}': task:<id>, agent:<id> or thread:task:<id>`);
  }
}
