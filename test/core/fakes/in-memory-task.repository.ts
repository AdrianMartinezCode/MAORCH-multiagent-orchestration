import type { Caller } from "../../../src/core/domain/caller.ts";
import type { AgentId } from "../../../src/core/domain/types.ts";
import {
  type NewTask,
  Task,
} from "../../../src/core/task/domain/model/task.ts";
import type {
  TaskEvent,
  TaskEventType,
} from "../../../src/core/task/domain/model/task-event.ts";
import type { TaskState } from "../../../src/core/task/domain/model/task-state.ts";
import type { TaskRepository } from "../../../src/core/task/ports/out/task.repository.ts";
import { aTask } from "./a-task.ts";
import { aTaskEvent } from "./a-task-event.ts";

type Outcome = { result?: string; error?: string; question?: string };

const now = () => new Date().toISOString();

/** As the SQLite adapter, which stops a corrupt parent loop there. */
const MAX_CHAIN = 64;

/** Behaves as `SqliteTaskRepository`: see test/task-repository.contract.test.ts. */
export class InMemoryTaskRepository implements TaskRepository {
  private readonly rows = new Map<string, Task>();
  private readonly log: (TaskEvent & { cursor: number })[] = [];
  /** What callers appended, without the `task.state` events of the moves. */
  readonly appended: TaskEvent[] = [];

  /** Puts a task in whatever state, for arranging a test; it records no event. */
  seed(task: Task): Task {
    this.rows.set(task.id, task);
    return { ...task };
  }

  add(task: Task): void {
    if (this.rows.has(task.id)) throw new Error(`task ${task.id} exists`);
    this.store(task);
  }

  save(task: Task): void {
    if (this.rows.has(task.id)) this.store(task);
  }

  create(t: NewTask): Task {
    const id = t.id ?? `t_${this.rows.size.toString(16).padStart(8, "0")}`;
    if (this.rows.has(id)) throw new Error(`task ${id} exists`);
    const at = now();
    this.seed(
      aTask({
        ...t,
        id,
        thread: Task.threadOf(id),
        state: "submitted",
        createdAt: at,
        updatedAt: at,
      }),
    );
    this.write(id, "task.state", { state: "submitted" });
    return this.require(id);
  }

  get(id: string): Task | null {
    const task = this.rows.get(id);
    return task ? { ...task } : null;
  }

  ofThread(thread: string): Task | null {
    const id = Task.idOf(thread);
    return id ? this.get(id) : null;
  }

  list(
    opts: {
      limit?: number;
      requestedBy?: Caller;
      allUnfinished?: boolean;
    } = {},
  ): Task[] {
    let finished = 0;
    return this.oldestFirst()
      .reverse()
      .filter((t) => !opts.requestedBy || t.requestedBy === opts.requestedBy)
      .filter((t) => {
        if (opts.allUnfinished && !Task.isFinal(t.state)) return true;
        finished += 1;
        return finished <= (opts.limit ?? 100);
      })
      .map((t) => ({ ...t }));
  }

  setState(id: string, state: TaskState, opts: Outcome = {}): Task {
    const task = this.require(id);
    if (!Task.canMove(task.state, state)) {
      throw new Error(`task ${id} is ${task.state}, cannot become ${state}`);
    }
    const { result, error, question } = opts;
    this.rows.set(id, {
      ...task,
      state,
      ...(result !== undefined && { result }),
      ...(error !== undefined && { error }),
      updatedAt: now(),
    });
    this.write(id, "task.state", {
      state,
      from: task.state,
      ...(result !== undefined && { result }),
      ...(error !== undefined && { error }),
      ...(question !== undefined && { question }),
    });
    return this.require(id);
  }

  move(id: string, state: TaskState, opts?: Outcome): Task | null {
    const task = this.get(id);
    if (!task || !Task.canMove(task.state, state)) return null;
    return this.setState(id, state, opts);
  }

  addCost(id: string, usd: number): void {
    const task = this.get(id);
    if (!task) return;
    const costUsd = task.costUsd + usd;
    this.rows.set(id, { ...task, costUsd, updatedAt: now() });
  }

  append(
    taskId: string,
    type: TaskEventType,
    data: Record<string, unknown> = {},
  ): TaskEvent {
    const event = this.write(taskId, type, data);
    if (type !== "task.state") this.appended.push(event);
    return event;
  }

  events(taskId: string, afterSeq = 0, limit = 200): TaskEvent[] {
    return this.of(taskId)
      .filter((e) => e.seq > afterSeq)
      .slice(0, limit);
  }

  eventsOfType(taskId: string, type: TaskEventType): TaskEvent[] {
    return this.of(taskId).filter((e) => e.type === type);
  }

  openCount(requestedBy: Caller): number {
    return [...this.rows.values()].filter(
      (t) => t.requestedBy === requestedBy && !Task.isFinal(t.state),
    ).length;
  }

  runningCount(agent: AgentId): number {
    return [...this.rows.values()].filter(
      (t) =>
        t.agent === agent &&
        (t.state === "working" || t.state === "input-required"),
    ).length;
  }

  chain(id: string): Task[] {
    const out: Task[] = [];
    let task = this.get(id);
    while (task && out.length < MAX_CHAIN) {
      out.push(task);
      task = task.parentTaskId ? this.get(task.parentTaskId) : null;
    }
    return out;
  }

  children(id: string): Task[] {
    return this.oldestFirst()
      .filter((t) => t.parentTaskId === id)
      .map((t) => ({ ...t }));
  }

  workflowTasks(): Task[] {
    return this.list({ limit: this.rows.size }).filter((t) =>
      t.input.startsWith("Workflow: "),
    );
  }

  eventsSince(cursor: number, limit = 200): (TaskEvent & { cursor: number })[] {
    return structuredClone(
      this.log.filter((e) => e.cursor > cursor).slice(0, limit),
    );
  }

  latestCursor(): number {
    return this.log.length;
  }

  /** As SQLite, which has no column for `workflow` and `step`. */
  private store({ workflow: _, step: __, ...task }: Task): void {
    this.rows.set(task.id, task);
  }

  private require(id: string): Task {
    const task = this.get(id);
    if (!task) throw new Error(`no task ${id}`);
    return task;
  }

  /** By creation time, then by creation order (the sort is stable). */
  private oldestFirst(): Task[] {
    return [...this.rows.values()].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }

  private of(taskId: string): TaskEvent[] {
    return this.log
      .filter((e) => e.taskId === taskId)
      .map(({ cursor: _, ...event }) => structuredClone(event));
  }

  private write(
    taskId: string,
    type: TaskEventType,
    data: Record<string, unknown>,
  ): TaskEvent {
    const seq = this.of(taskId).length + 1;
    const event = aTaskEvent({ taskId, seq, type, data, at: now() });
    // The log holds what SQLite would read back; the caller gets its own object.
    const stored = JSON.parse(JSON.stringify(data));
    this.log.push({ ...event, data: stored, cursor: this.log.length + 1 });
    return event;
  }
}
