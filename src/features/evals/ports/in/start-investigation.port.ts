import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { StartInvestigationCommand } from "../../commands/start-investigation/start-investigation.command.ts";

/** Makes the task that investigates a report. */
export interface StartInvestigationPort
  extends UseCase<StartInvestigationCommand, { taskId: string }> {}
