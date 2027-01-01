import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NoteChangeNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`change ${id} not found`);
  }
}
