import { DomainError } from "../../../../core/shared/domain.error.ts";

export class AmbiguousNoteError extends DomainError {
  readonly kind = "invalid";

  constructor(hits: string[]) {
    const quoted = hits.map((h) => `"${h}"`).join(", ");
    super(`${hits.length} notes match; quote more of one: ${quoted}`);
  }
}
