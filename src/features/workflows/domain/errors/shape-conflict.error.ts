import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Someone else changed the shape since it was read, so nothing was written. */
export class ShapeConflictError extends DomainError {
  override readonly name = "ShapeConflictError";
  readonly kind = "conflict";

  constructor(id: string) {
    super(`The shape \`${id}\` changed since it was read; read it again.`);
  }
}
