import { DomainError } from "../../../../core/shared/domain.error.ts";

export class UnknownReportTargetError extends DomainError {
  readonly kind = "invalid";

  constructor(target: string) {
    super(`no agent or team ${target}`);
  }
}
