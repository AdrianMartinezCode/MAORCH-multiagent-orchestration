import { DomainError } from "../../../../core/shared/domain.error.ts";

/** No such run, or none that the caller may act on. */
export class RunNotFoundError extends DomainError {
  override readonly name = "RunNotFoundError";
  readonly kind = "not_found";

  constructor(id: string) {
    super(`No run of yours is \`${id}\`.`);
  }
}
