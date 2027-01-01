// One run of an agent over one delivered message.

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { ToolCall } from "./tool-call.ts";
import type { TurnMetrics } from "./turn-metrics.ts";

/** `cancelled`: the human stopped the thread while the turn ran (ADR 0058). */
export type TurnStatus = "done" | "released" | "failed" | "cancelled";

/** What a runner reports for one delivered message. */
export type TurnResult = {
  readonly status: TurnStatus;
  /** The turn's final text, when it committed. */
  readonly output?: string;
  readonly error?: string;
  /** The runner's turn timer stopped the turn (ADR 0116); only on `released`. */
  readonly timedOut?: true;
};

/** What the dispatcher reports for one claimed message. */
export type TurnOutcome = {
  readonly message: Message;
  readonly status: TurnStatus;
  readonly error?: string;
  readonly timedOut?: true;
};

export type TurnRecord = {
  readonly messageId: string;
  readonly agent: AgentId;
  readonly outputText: string;
  readonly toolCalls: ToolCall[];
  /** What the turn used (ADR 0053). */
  readonly metrics?: TurnMetrics;
};
