import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { RecoverEvalRunsCommand } from "../../commands/recover-eval-runs/recover-eval-runs.command.ts";

export interface RecoverEvalRunsPort
  extends UseCase<RecoverEvalRunsCommand, void> {}
