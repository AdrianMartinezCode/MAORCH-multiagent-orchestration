// `pnpm cli cancel <thread>`: cancels a thread's queued and running messages
// (ADR 0058). A running turn is not killed, but it can no longer commit.
import { CancelThreadCommand } from "../../../../core/engine/cancel-thread/cancel-thread.command.ts";
import type { CancelThreadPort } from "../../../../core/engine/cancel-thread/cancel-thread.port.ts";

export function cancelThreadCli(
  cancelThread: CancelThreadPort,
  thread: string,
  out: (line: string) => void,
): void {
  const { messageIds, dismissed } = cancelThread.execute(
    new CancelThreadCommand(thread),
  );
  const also = dismissed
    ? ` and dismissed ${dismissed} approval(s) or question(s)`
    : "";
  out(
    messageIds.length === 0 && dismissed === 0
      ? `nothing to cancel in thread ${thread}`
      : `cancelled ${messageIds.length} message(s)${also} in thread ${thread}`,
  );
}
