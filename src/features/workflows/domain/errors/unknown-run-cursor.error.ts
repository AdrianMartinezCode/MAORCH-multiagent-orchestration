import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A list of runs was asked to go on from a run that is not one. */
export class UnknownRunCursorError extends DomainError {
  override readonly name = "UnknownRunCursorError";
  readonly kind = "invalid";

  constructor(id: string) {
    super(`\`before\` is not the id of a run: \`${id}\`.`);
  }
}
