import { DomainError } from "../../../../core/shared/domain.error.ts";
import type { ShapeScope } from "../model/shape.ts";

/** A name is of one active or draft persistent shape in its scope. */
export class ShapeNameTakenError extends DomainError {
  override readonly name = "ShapeNameTakenError";
  readonly kind = "conflict";

  constructor(name: string, scope: ShapeScope) {
    super(
      `The scope \`${scope}\` already has a shape named \`${name}\`; choose another name.`,
    );
  }
}
