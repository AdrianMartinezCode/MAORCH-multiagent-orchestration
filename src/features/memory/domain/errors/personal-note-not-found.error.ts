import { DomainError } from "../../../../core/shared/domain.error.ts";

export class PersonalNoteNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(file: string, files: string[]) {
    super(`no claude note '${file}'; notes: ${files.join(", ") || "none"}`);
  }
}
