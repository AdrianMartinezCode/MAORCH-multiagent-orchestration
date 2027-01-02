import type { AgentId, TeamId } from "../../../agent/domain/model/agent-id.ts";
import type { Effort } from "../../../agent/domain/model/agent-spec.ts";
import type { EndedThread } from "../../../message/domain/model/ended-thread.ts";
import type { Message } from "../../../message/domain/model/message.ts";
import type { Caller } from "../../../shared/caller.ts";

/** What applying changes queued and cancelled, to announce after the commit. */
export type TaskChangeResult = {
  queued: Message[];
  cancelled: EndedThread[];
};

/** A new task's first message, in place of its input. */
export type TaskOpening = {
  readonly body: string;
  /** Told the id of that message. */
  sent(messageId: string): void;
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
      /** The budget the creator asked for, as it gave it. */
      requestedBudgetUsd?: number;
      /** The repo the agent works in, normalised (ADR 0073). */
      workspace?: string;
      /** The `team:<id>` it was addressed to; `agent` is its lead (ADR 0096). */
      team?: TeamId;
      /** The effort of the task's turns, in place of the agent's own. */
      effort?: Effort;
      /** False when the creator follows the task itself: no notices. */
      notifiesCaller?: boolean;
      /** The task's thread is tainted from the start. */
      tainted?: boolean;
      /** Absent for the human and outside callers: they read tasks instead. */
      replyThread?: string;
      cause?: string;
      /**
       * For a task of the server's own: called once the task is stored, before
       * its message is queued, for a message the server words itself.
       */
      opening?: () => TaskOpening | undefined;
    }
  /** Marks an existing task's thread as tainted, for good. */
  | { op: "taint"; taskId: string }
  | {
      op: "update";
      taskId: string;
      state: "input-required" | "completed" | "failed";
      message: string;
      /**
       * On `input-required` only: the reply is stored and queues no message for
       * the task's agent. Applying it to a task that is not working throws.
       */
      quiet?: true;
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
