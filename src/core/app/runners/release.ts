import type { TurnResult } from "../../turn/ports/out/agent.runner.ts";
import type { Message } from "../../message/domain/model/message.ts";
import type { MessageQueue } from "../../message/ports/out/message.queue.ts";

/**
 * What a runner reports for a turn that did not commit: cancelled when the
 * message is no longer claimed (the human cancelled it), otherwise released
 * back to the queue with `error`.
 */
export function releaseOrCancelled(
  store: Pick<MessageQueue, "get" | "release">,
  message: Message,
  error: string,
  opts: { timedOut?: boolean } = {},
): TurnResult {
  const current = store.get(message.id);
  if (current?.status !== "claimed") {
    return { status: "cancelled", error: current?.lastError ?? error };
  }
  // Back to queued; claimNext marks it failed once it used every attempt.
  store.release(message.id, error);
  return {
    status: "released",
    error,
    ...(opts.timedOut && { timedOut: true }),
  };
}
