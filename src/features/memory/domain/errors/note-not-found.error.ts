import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NoteNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(noteId: string, agent: string) {
    super(`note ${noteId} not found in the memory of ${agent}`);
  }
}
