import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { AdvanceOpenRunsCommand } from "../../commands/advance-open-runs/advance-open-runs.command.ts";

/** Advances every open run once, the oldest first, one after another. */
export interface AdvanceOpenRunsPort
  extends UseCase<AdvanceOpenRunsCommand, Promise<void>> {
  execute(command?: AdvanceOpenRunsCommand): Promise<void>;
}
