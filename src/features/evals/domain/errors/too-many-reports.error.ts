import { DomainError } from "../../../../core/shared/domain.error.ts";
import { REPORTS_PER_TASK } from "../model/report.ts";

export class TooManyReportsError extends DomainError {
  readonly kind = "invalid";

  constructor(fromTask: string) {
    super(
      `one task may file at most ${REPORTS_PER_TASK} reports (${REPORTS_PER_TASK} reports are filed from ${fromTask})`,
    );
  }
}
