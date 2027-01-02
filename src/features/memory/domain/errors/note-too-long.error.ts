import { DomainError } from "../../../../core/shared/domain.error.ts";
import { NOTE_MAX } from "../model/memory-section.ts";

export class NoteTooLongError extends DomainError {
  readonly kind = "invalid";

  constructor(length: number) {
    super(`the note has ${length} characters; keep it to ${NOTE_MAX}`);
  }
}
