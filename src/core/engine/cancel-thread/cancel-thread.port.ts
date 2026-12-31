import type { UseCase } from "../../shared/use-case.ts";
import type { CancelThreadCommand } from "./cancel-thread.command.ts";

export type CancelledThread = {
  /** The thread's own messages that will never commit. */
  messageIds: string[];
  /** How many running turns were aborted. */
  stopped: number;
  /** Approvals and questions dismissed, here and in the tasks below. */
  dismissed: number;
};

/** Stops a thread and the tasks below it: queued messages never run. */
export interface CancelThreadPort
  extends UseCase<CancelThreadCommand, CancelledThread> {}
