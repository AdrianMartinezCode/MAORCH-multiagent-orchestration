import { DomainError } from "../../../../core/shared/domain.error.ts";

export class ScaffoldFilesExistError extends DomainError {
  override readonly name = "ScaffoldFilesExistError";
  readonly kind = "conflict";

  constructor(existing: readonly string[]) {
    super(
      `not overwriting ${existing.length} existing file(s): ${existing.join(", ")}`,
    );
  }
}
