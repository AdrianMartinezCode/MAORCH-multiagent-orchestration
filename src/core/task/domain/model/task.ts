// A task (ADR 0064, 0065): what it holds, the moves it allows and the `task:<id>`
// thread its messages run in.

import type { AgentId, TeamId } from "../../../agent/domain/model/agent-id.ts";
import type { Caller } from "../../../domain/caller.ts";
import { InvalidTaskError } from "../errors/invalid-task.error.ts";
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
  /** The repo the task's agent works in, when the caller named one (ADR 0073). */
  readonly workspace?: string;
  /** The `team:<id>` it was addressed to; `agent` is that team's lead (ADR 0096). */
  readonly team?: TeamId;
  readonly costUsd: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  /**
   * Set only when the page's routes serialize the task: the workflow named by
   * an input starting `Workflow: <name>`, and its current step (ADR 0115).
   * Never stored.
   */
  readonly workflow?: string;
  readonly step?: string;
};

const THREAD_PREFIX = "task:";

export const Task = {
  /** Makes every new task, so the rules are checked in one place. */
  create(fields: TaskFields, at: string): Task {
    if (!fields.input.trim()) throw new InvalidTaskError("input is empty");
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
      | "workspace"
      | "team"
    >
  >;

/** What a new task is made of: `NewTask` with its id already given. */
export type TaskFields = NewTask & Pick<Task, "id">;

/** What a move says about how the task ended. */
export type TaskOutcome = Partial<Pick<Task, "result" | "error">>;
