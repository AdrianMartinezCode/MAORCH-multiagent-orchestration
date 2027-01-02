import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { AdvanceRunCommand } from "../../commands/advance-run/advance-run.command.ts";

/** Does nothing for a run that is not open, or not stored. */
export interface AdvanceRunPort
  extends UseCase<AdvanceRunCommand, Promise<void>> {}
