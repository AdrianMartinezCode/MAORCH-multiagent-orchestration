import type { StoredMessage } from "../../../src/core/message/domain/model/message.ts";
import type {
  ThreadSummary,
  ThreadTurnMetrics,
} from "../../../src/core/message/domain/model/thread.ts";
import type { ThreadReader } from "../../../src/core/message/ports/out/thread.reader.ts";

/** Threads from the rows a test pushes; `threads` keeps the pushed order. */
export class InMemoryThreadReader implements ThreadReader {
  readonly messages: StoredMessage[] = [];
  readonly summaries: ThreadSummary[] = [];
  readonly turns = new Map<string, ThreadTurnMetrics[]>();

  threadTurns(thread: string): number {
    return this.threadTurnMetrics(thread).length;
  }

  threadTainted(thread: string): boolean {
    return this.messages.some(
      (m) => m.thread === thread && m.from.startsWith("source:"),
    );
  }

  threads(limit?: number): ThreadSummary[] {
    return this.summaries.slice(0, limit);
  }

  threadTurnMetrics(thread: string): ThreadTurnMetrics[] {
    return this.turns.get(thread) ?? [];
  }

  threadMessages(thread: string): StoredMessage[] {
    return this.messages.filter((m) => m.thread === thread);
  }
}
