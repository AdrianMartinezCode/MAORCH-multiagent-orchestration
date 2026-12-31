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

  create(t: NewTask): Task {
    const id = t.id ?? `t_${this.rows.size}`;
    if (this.rows.has(id)) throw new Error(`task ${id} exists`);
    this.seed(
      aTask({ ...t, id, thread: Task.threadOf(id), state: "submitted" }),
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
    return [...this.rows.values()]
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
    if (task) this.rows.set(id, { ...task, costUsd: task.costUsd + usd });
  }

  append(
    taskId: string,
    type: TaskEventType,
    data: Record<string, unknown> = {},
  ): TaskEvent {
    const event = this.write(taskId, type, data);
    this.appended.push(event);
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
    const task = this.get(id);
    if (!task) return [];
    return [task, ...this.chain(task.parentTaskId ?? "")];
  }

  children(id: string): Task[] {
    return [...this.rows.values()]
      .filter((t) => t.parentTaskId === id)
      .map((t) => ({ ...t }));
  }

  workflowTasks(): Task[] {
    return this.list({ limit: this.rows.size }).filter((t) =>
      t.input.startsWith("Workflow: "),
    );
  }

  eventsSince(cursor: number, limit = 200): (TaskEvent & { cursor: number })[] {
    return this.log.filter((e) => e.cursor > cursor).slice(0, limit);
  }

  latestCursor(): number {
    return this.log.length;
  }

  private require(id: string): Task {
    const task = this.get(id);
    if (!task) throw new Error(`no task ${id}`);
    return task;
  }

  private of(taskId: string): TaskEvent[] {
    return this.log
      .filter((e) => e.taskId === taskId)
      .map(({ cursor: _, ...event }) => event);
  }

  private write(
    taskId: string,
    type: TaskEventType,
    data: Record<string, unknown>,
  ): TaskEvent {
    const seq = this.of(taskId).length + 1;
    const event = aTaskEvent({ taskId, seq, type, data });
    this.log.push({ ...event, cursor: this.log.length + 1 });
    return event;
  }
}
