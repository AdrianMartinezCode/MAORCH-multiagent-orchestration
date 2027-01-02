import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A change of a shape that only its own source makes new versions of. */
export class ShapeNotEditableError extends DomainError {
  readonly kind = "denied";

  constructor(name: string, origin: "maorch" | "plugin") {
    super(
      `\`${name}\` comes from ${origin} and is not edited; change a copy of it.`,
    );
  }
}
