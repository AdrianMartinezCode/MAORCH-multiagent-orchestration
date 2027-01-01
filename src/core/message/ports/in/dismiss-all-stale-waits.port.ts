import type { UseCase } from "../../../shared/use-case.ts";
import type { DismissAllStaleWaitsCommand } from "../../commands/dismiss-all-stale-waits/dismiss-all-stale-waits.command.ts";
import type { DismissedWaits } from "../../domain/model/ended-thread.ts";

/**
 * Dismisses what ended tasks left behind, in every thread with something open,
 * in its own unit of work; run once when the server starts.
 */
export interface DismissAllStaleWaitsPort
  extends UseCase<DismissAllStaleWaitsCommand, DismissedWaits> {}
