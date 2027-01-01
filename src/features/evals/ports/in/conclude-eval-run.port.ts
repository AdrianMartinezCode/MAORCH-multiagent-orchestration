import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { ConcludeEvalRunCommand } from "../../commands/conclude-eval-run/conclude-eval-run.command.ts";

export interface ConcludeEvalRunPort
  extends UseCase<
    ConcludeEvalRunCommand,
    { runId: string; proposalId?: string; status?: string }
  > {}
