// A task (ADR 0064, 0065): what it holds, the moves it allows and the `task:<id>`
// thread its messages run in.

import type { AgentId, TeamId } from "../../../agent/domain/model/agent-id.ts";
import type { Effort } from "../../../agent/domain/model/agent-spec.ts";
import type { Caller } from "../../../shared/caller.ts";
import type { DomainError } from "../../../shared/domain.error.ts";
import { InvalidTaskError } from "../errors/invalid-task.error.ts";
import { TaskStateError } from "../errors/task-state.error.ts";
import { FINAL_STATES, MOVES, type TaskState } from "./task-state.ts";

export type Task = {
  /** `t_` + 8 hex. */
  readonly id: string;
  /** The agent that does the work. */
  readonly agent: AgentId;
  readonly requestedBy: Caller;
  /** The task whose run created this one. */
  readonly parentTaskId?: string;
  /** `task:<id>`: the thread the task's messages run in. */
  readonly thread: string;
  /** The caller's thread, where an agent caller hears back (ADR 0065). */
  readonly replyThread?: string;
  /** The message whose turn created the task. */
  readonly cause?: string;
  readonly input: string;
  readonly state: TaskState;
  readonly result?: string;
  readonly error?: string;
  readonly budgetUsd?: number;
  /** The budget its creator asked for; it only lowers `budgetUsd`. */
  readonly requestedBudgetUsd?: number;
  /** The repo the task's agent works in, when the caller named one (ADR 0073). */
  readonly workspace?: string;
  /** The `team:<id>` it was addressed to; `agent` is that team's lead (ADR 0096). */
  readonly team?: TeamId;
  /** The effort of its turns, in place of the agent's own. */
  readonly effort?: Effort;
  /**
   * False when the one who created it follows it itself: its caller gets no
   * notice of it. Absent means true.
   */
  readonly notifiesCaller?: boolean;
  /** Its thread is tainted (ADR 0039). Once set it is never taken away. */
  readonly tainted?: boolean;
  readonly costUsd: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};

const THREAD_PREFIX = "task:";

export const Task = {
  /** Refuses a blank input; also asked before the gate, which comes before `create`. */
  checkInput(input: string): void {
    if (!input.trim()) throw new InvalidTaskError("input is empty");
  },
  /** Refuses a requested budget that is no amount; also asked before the gate. */
  checkRequestedBudget(budgetUsd: number | undefined): void {
    if (budgetUsd === undefined) return;
    if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
      throw new InvalidTaskError("budget_usd must be a positive number");
    }
  },
  /** Makes every new task, so the rules are checked in one place. */
  create(fields: TaskFields, at: string): Task {
    Task.checkInput(fields.input);
    return {
      ...fields,
      thread: Task.threadOf(fields.id),
      state: "submitted",
      costUsd: 0,
      createdAt: at,
      updatedAt: at,
    };
  },
  /**
   * The task in `state`, or null when the move is not allowed. A result or an
   * error not given keeps the old one.
   */
  move(
    task: Task,
    state: TaskState,
    { result, error }: TaskOutcome,
    at: string,
  ): Task | null {
    if (!Task.canMove(task.state, state)) return null;
    return {
      ...task,
      state,
      ...(result !== undefined && { result }),
      ...(error !== undefined && { error }),
      updatedAt: at,
    };
  },
  /** The thread a task's messages run in. */
  threadOf: (id: string): string => `${THREAD_PREFIX}${id}`,
  /** The task a thread belongs to, or null for any other thread. */
  idOf: (thread: string): string | null =>
    thread.startsWith(THREAD_PREFIX)
      ? thread.slice(THREAD_PREFIX.length)
      : null,
  canMove: (from: TaskState, to: TaskState): boolean =>
    MOVES[from].includes(to),
  /** Whether a task in `state` never leaves it. */
  isFinal: (state: TaskState): boolean => FINAL_STATES.includes(state),
  /** Ended without a result: nothing waiting in its thread is decided any more. */
  endedBadly: (state: TaskState): boolean =>
    state === "canceled" || state === "failed",
  /** Why the task cannot be cancelled, or null. */
  cancelRefusal: (task: Task): DomainError | null =>
    Task.isFinal(task.state) ? new TaskStateError(task.id, task.state) : null,
  /** What a task may still spend of its own budget; unlike `budgetLeft`, open children hold none of it. */
  ownBudgetLeft(task: Task | null): number | undefined {
    if (task?.budgetUsd === undefined) return undefined;
    return Math.max(0, task.budgetUsd - task.costUsd);
  },
  /** Whether the task a message belongs to has spent its budget. */
  overBudget: (task: Task | null): boolean =>
    task?.budgetUsd !== undefined && task.costUsd >= task.budgetUsd,
};

export type NewTask = Pick<Task, "agent" | "requestedBy" | "input"> &
  Partial<
    Pick<
      Task,
      | "id"
      | "parentTaskId"
      | "replyThread"
      | "cause"
      | "budgetUsd"
      | "requestedBudgetUsd"
      | "workspace"
      | "team"
      | "effort"
      | "notifiesCaller"
      | "tainted"
    >
  >;

/** What a new task is made of: `NewTask` with its id already given. */
export type TaskFields = NewTask & Pick<Task, "id">;

/** What a move says about how the task ended. */
export type TaskOutcome = Partial<Pick<Task, "result" | "error">>;
