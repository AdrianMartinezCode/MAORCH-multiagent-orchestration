import { DomainError } from "../../../../core/shared/domain.error.ts";

/** Reports refuse eval trials: as the task a report names, or as the one it is filed from. */
export class TrialNotReportableError extends DomainError {
  readonly kind = "invalid";

  /** `named` is the trial the report names; without it the reporter is one. */
  constructor(named?: string) {
    super(
      named === undefined
        ? "a task of an eval run does not report"
        : `task ${named} belongs to an eval run, which reports refuse`,
    );
  }
}
