import type { UseCase } from "../../../shared/use-case.ts";
import type { DismissStaleWaitsCommand } from "../../commands/dismiss-stale-waits/dismiss-stale-waits.command.ts";
import type { EndedThread } from "../../domain/model/ended-thread.ts";

/**
 * Dismisses the thread's waits if its task ended badly, and says why; null if
 * the thread is live. Its messages are left, so `ids` is empty. Runs inside the
 * caller's transaction and publishes nothing.
 */
export interface DismissStaleWaitsPort
  extends UseCase<
    DismissStaleWaitsCommand,
    (EndedThread & { why: string }) | null
  > {}
