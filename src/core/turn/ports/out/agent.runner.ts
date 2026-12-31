import type { AgentFolderReader } from "../../../agent/ports/out/agent-folder.reader.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { TurnResult } from "../../domain/model/turn.ts";

/**
 * Runs one turn for a claimed message (ADR 0004, trimmed in ADR 0020). The runner
 * owns the message's next state: it commits with `complete`, or calls `release`/`fail`.
 * Never throws.
 */
export interface AgentRunner {
  /** `signal` aborts when the human cancels the thread (ADR 0058). */
  deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
  ): Promise<TurnResult>;
}
