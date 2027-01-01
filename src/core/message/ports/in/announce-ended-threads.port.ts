import type { UseCase } from "../../../shared/use-case.ts";
import type { AnnounceEndedThreadsCommand } from "../../commands/announce-ended-threads/announce-ended-threads.command.ts";

/**
 * Publishes what ending threads did: for each, `thread_cancelled` when messages
 * stopped, then its approvals, then its questions. Call after the commit. It
 * stops no turn itself: `RunningTurnRegistry.follow` does, on the same bus.
 */
export interface AnnounceEndedThreadsPort
  extends UseCase<AnnounceEndedThreadsCommand, void> {}
