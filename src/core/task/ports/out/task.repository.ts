// Tasks with A2A states and their stored event log (ADR 0064).
import type { Caller } from "../../../domain/caller.ts";
import type { NewTask, Task } from "../../domain/model/task.ts";
import type {
  TaskEvent,
  TaskEventType,
} from "../../domain/model/task-event.ts";
import type { TaskState } from "../../domain/model/task-state.ts";

export interface TaskRepository {
  /** Stores a new task as it is, with no event; throws when the id is taken. */
  add(task: Task): void;
  /** Writes the task over the stored one; nothing when there is none. */
  save(task: Task): void;
  // create, setState and move only seed tests now: the use cases call add and
  // save (ADR 0206). A script replaces those calls, then the three go.
  /** A new `submitted` task; its `task.state` event is `seq` 1. */
  create(t: NewTask): Task;
  get(id: string): Task | null;
  /** The task whose thread this is; null for any other thread. */
  ofThread(thread: string): Task | null;
  /**
   * Newest first. `allUnfinished` returns every task not in a final state,
   * however old, and `limit` then counts only the finished ones.
   */
  list(opts?: {
    limit?: number;
    requestedBy?: Caller;
    allUnfinished?: boolean;
  }): Task[];
  // Only seeds tests, as `create` above.
  /**
   * Moves the task and appends its `task.state` event, in one transaction.
   * Throws on an unknown task or a move the state machine refuses.
   */
  setState(
    id: string,
    state: TaskState,
    opts?: { result?: string; error?: string; question?: string },
  ): Task;
  // Only seeds tests, as `create` above.
  /** `setState`, but null when the task is gone or the move is not allowed. */
  move(
    id: string,
    state: TaskState,
    opts?: { result?: string; error?: string; question?: string },
  ): Task | null;
  addCost(id: string, usd: number): void;
  /** Appends one event with the task's next `seq`. */
  append(
    taskId: string,
    type: TaskEventType,
    data?: Record<string, unknown>,
  ): TaskEvent;
  /** Events with `seq > afterSeq`, oldest first. */
  events(taskId: string, afterSeq?: number, limit?: number): TaskEvent[];
  /** Every event of one type, oldest first (`events` stops at 200 rows). */
  eventsOfType(taskId: string, type: TaskEventType): TaskEvent[];
  /** Tasks the caller asked for that are not final. */
  openCount(requestedBy: Caller): number;
  /** The task, then its parent, up to the root. Empty for an unknown id. */
  chain(id: string): Task[];
  /** Tasks whose parent is `id`, oldest first. */
  children(id: string): Task[];
  /** Tasks whose input starts `Workflow: `, newest first (ADR 0115). */
  workflowTasks(): Task[];
  /**
   * Events of every task after a store-wide cursor, oldest first, with the
   * cursor of each (ADR 0070). `latestCursor()` starts a feed at "now".
   */
  eventsSince(
    cursor: number,
    limit?: number,
  ): (TaskEvent & { cursor: number })[];
  latestCursor(): number;
}
