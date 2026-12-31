import type { AgentFolderReader } from "../../../agent/ports/out/agent-folder.reader.ts";
import type { TurnStatus } from "../../../model/domain/model/model-call.ts";
import type { Message } from "../../../message/domain/model/message.ts";

export type { TurnStatus };

/** What a runner reports for one delivered message. */
export type TurnResult = {
  status: TurnStatus;
  /** The turn's final text, when it committed. */
  output?: string;
  error?: string;
  /** The runner's turn timer stopped the turn (ADR 0116); only on `released`. */
  timedOut?: true;
};

/** What the dispatcher reports for one claimed message. */
export type TurnOutcome = {
  message: Message;
  status: TurnStatus;
  error?: string;
  timedOut?: true;
};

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
