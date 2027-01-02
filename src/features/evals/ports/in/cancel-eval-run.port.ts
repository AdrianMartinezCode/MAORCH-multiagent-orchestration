import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CancelEvalRunCommand } from "../../commands/cancel-eval-run/cancel-eval-run.command.ts";

/** Throws EvalRunNotFoundError, NotYourEvalRunError or EvalRunNotRunningError. */
export interface CancelEvalRunPort
  extends UseCase<CancelEvalRunCommand, void> {}
