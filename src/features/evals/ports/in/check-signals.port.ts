import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CheckSignalsCommand } from "../../commands/check-signals/check-signals.command.ts";
import type { Report } from "../../domain/model/report.ts";

/** Reports what looks wrong in the numbers; answers the reports it made, in order. */
export interface CheckSignalsPort
  extends UseCase<CheckSignalsCommand, Report[]> {}
