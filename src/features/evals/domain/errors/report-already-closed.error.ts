import { DomainError } from "../../../../core/shared/domain.error.ts";

export class ReportAlreadyClosedError extends DomainError {
  readonly kind = "invalid";

  constructor(id: string) {
    super(`report ${id} is already closed`);
  }
}
