// Until E3 and E5 move what waits on the human, the type stays with dismiss.ts.
import type { CancelledThread } from "../../../app/dismiss.ts";
import type { Caller } from "../../../domain/caller.ts";
import type { AgentId, Envelope, TeamId } from "../../../domain/types.ts";

export type { CancelledThread };

/** What applying changes queued and cancelled, to announce after the commit. */
export type TaskChangeResult = {
  queued: Envelope[];
  cancelled: CancelledThread[];
};

/** A task change a turn asked for, applied only when the turn commits. */
export type TaskChange =
  | {
      op: "create";
      id: string;
      agent: AgentId;
      input: string;
      requestedBy: Caller;
      parentTaskId?: string;
      /** From the target's cap and the parent's budget left (ADR 0067). */
      budgetUsd?: number;
      /** The repo the agent works in, normalised (ADR 0073). */
      workspace?: string;
      /** The `team:<id>` it was addressed to; `agent` is its lead (ADR 0096). */
      team?: TeamId;
      /** Absent for the human and outside callers: they read tasks instead. */
      replyThread?: string;
      cause?: string;
    }
  | {
      op: "update";
      taskId: string;
      state: "input-required" | "completed" | "failed";
      message: string;
    }
  | {
      op: "reply";
      taskId: string;
      from: Caller;
      message: string;
      cause?: string;
      /** How the reply reached a task its sender did not create (ADR 0114). */
      via?: string;
    }
  | {
      op: "cancel";
      taskId: string;
      by: Caller;
      /** The thread the cancel is made from; absent outside an agent's turn. */
      thread?: string;
      /** Replaces `canceled by <by>`as the task's error and its subtasks' (ADR 0154: `plugin removed`). */
      reason?: string;
    };
