import type { TurnMetrics } from "../../../domain/metrics.ts";
import type { StoredMessage } from "../../domain/model/message.ts";
import type {
  ThreadSummary,
  ThreadTurnMetrics,
} from "../../domain/model/thread.ts";

// What a thread's list row shows beyond its messages: cost, budget, who is
// working, what waits on the human and whether it failed (ui redesign, step 3).
export interface ThreadReader {
  /** Number of committed turns triggered by messages in `thread`. */
  threadTurns(thread: string): number;
  /** Whether the thread holds a message from `source:*` (ADR 0039). */
  threadTainted(thread: string): boolean;
  /** Threads, most recently active first (ADR 0043). */
  threads(limit?: number): ThreadSummary[];
  /** The thread's committed turns with their metrics, oldest first (ADR 0057). */
  threadTurnMetrics(thread: string): ThreadTurnMetrics[];
  /** Every message in a thread, oldest first. */
  threadMessages(thread: string): StoredMessage[];
}
