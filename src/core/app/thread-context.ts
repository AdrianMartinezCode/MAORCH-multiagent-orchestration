import type { ThreadContext } from "../gate/ports/out/action.policy.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { ThreadReader } from "../message/ports/out/thread.reader.ts";

/** The gate's view of the thread a message belongs to (ADR 0035). */
export function threadContext(
  store: Pick<ThreadReader, "threadTurns" | "threadTainted">,
  message: Message,
): ThreadContext {
  return {
    id: message.thread,
    hops: message.hops,
    turns: store.threadTurns(message.thread),
    tainted: store.threadTainted(message.thread),
  };
}
