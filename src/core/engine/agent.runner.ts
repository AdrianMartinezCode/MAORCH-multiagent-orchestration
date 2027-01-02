import type { Effort } from "../agent/domain/model/agent-spec.ts";
import type { AgentFolderReader } from "../agent/ports/out/agent-folder.reader.ts";
import type { Message } from "../message/domain/model/message.ts";
import type { TurnResult } from "../turn/domain/model/turn.ts";

/**
 * Runs one turn for a claimed message (ADR 0004, trimmed in ADR 0020). The runner
 * owns the message's next state: it commits with `complete`, or calls `release`/`fail`.
 * Never throws.
 */
export interface AgentRunner {
  /**
   * `signal` aborts when the human cancels the thread (ADR 0058). `taskEffort`
   * is the effort of the thread's task, which replaces the agent's; a runner
   * with no effort ignores it.
   */
  deliver(
    message: Message,
    agent: AgentFolderReader,
    signal?: AbortSignal,
    taskEffort?: Effort,
  ): Promise<TurnResult>;
}
