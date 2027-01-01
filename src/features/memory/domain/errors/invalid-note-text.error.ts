import { DomainError } from "../../../../core/shared/domain.error.ts";

/** A text an edit may not give a note. */
export class InvalidNoteTextError extends DomainError {
  readonly kind = "invalid";
}
