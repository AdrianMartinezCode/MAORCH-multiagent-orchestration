import type { UseCase } from "../../../shared/use-case.ts";
import type { DismissThreadWaitsCommand } from "../../commands/dismiss-thread-waits/dismiss-thread-waits.command.ts";
import type { DismissedWaits } from "../../domain/model/ended-thread.ts";

/**
 * Dismisses the thread's approvals and questions and leaves its messages. Runs
 * inside the caller's transaction and publishes nothing.
 */
export interface DismissThreadWaitsPort
  extends UseCase<DismissThreadWaitsCommand, DismissedWaits> {}
