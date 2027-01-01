import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { StartEvalRunCommand } from "../../commands/start-eval-run/start-eval-run.command.ts";
import type { RunReport } from "../../domain/model/run-end.ts";

export type StartedEvalRun = {
  runId: string;
  /** Settles when the last trial is graded. */
  done: Promise<RunReport>;
};

/** The run's row exists when it returns. Throws EvalRunRefusedError when nothing started. */
export interface StartEvalRunPort
  extends UseCase<StartEvalRunCommand, StartedEvalRun> {}
