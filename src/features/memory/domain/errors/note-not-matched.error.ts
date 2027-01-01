import { DomainError } from "../../../../core/shared/domain.error.ts";

export class NoteNotMatchedError extends DomainError {
  readonly kind = "not_found";

  constructor(topic: string, part: string) {
    super(`no note in '${topic}' contains '${part}'`);
  }
}
