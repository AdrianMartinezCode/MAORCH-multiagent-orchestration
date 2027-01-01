import { DomainError } from "../../../../core/shared/domain.error.ts";

export class ReportNotFoundError extends DomainError {
  readonly kind = "not_found";

  constructor(id: string) {
    super(`no report ${id}`);
  }
}
