import type { UseCase } from "../../../shared/use-case.ts";
import type { EndThreadCommand } from "../../commands/end-thread/end-thread.command.ts";
import type { EndedThread } from "../../domain/model/ended-thread.ts";

/**
 * Stops the thread's queued and running messages, then dismisses its waits.
 * Runs inside the caller's transaction and publishes nothing.
 */
export interface EndThreadPort extends UseCase<EndThreadCommand, EndedThread> {}
