import { DomainError } from "../../../../core/shared/domain.error.ts";

/** No such shape, or one the actor may not see: the two answer alike. */
export class ShapeNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(message: string) {
    super(message);
    this.name = "ShapeNotFoundError";
  }
}
