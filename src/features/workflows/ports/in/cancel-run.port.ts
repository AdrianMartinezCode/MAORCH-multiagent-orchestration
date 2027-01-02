import type { UseCase } from "../../../../core/shared/use-case.ts";
import type { CancelRunCommand } from "../../commands/cancel-run/cancel-run.command.ts";

/**
 * Says whether it canceled the run: false when it was over already. Throws
 * `RunNotFoundError` for no such run, and for one the caller may not cancel.
 */
export interface CancelRunPort extends UseCase<CancelRunCommand, boolean> {}
