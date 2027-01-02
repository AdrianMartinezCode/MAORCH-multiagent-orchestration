// Tasks with A2A states and their stored event log (ADR 0064).
import type { Caller } from "../../../shared/caller.ts";
import type { Task } from "../../domain/model/task.ts";
import type {
  TaskEvent,
  TaskEventType,
} from "../../domain/model/task-event.ts";

export interface TaskRepository {
  /** Stores a new task as it is, with no event; throws when the id is taken. */
  add(task: Task): void;
  /** Writes the task over the stored one; nothing when there is none. */
  save(task: Task): void;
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
  /** The human's tasks whose result is told in `thread`, oldest first. */
  openedFrom(thread: string): Task[];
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
