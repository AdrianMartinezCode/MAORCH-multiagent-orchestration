import { ApplyTaskChangesUseCase } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.use-case.ts";
import { CancelSubtasksUseCase } from "../../../src/core/task/commands/cancel-subtasks/cancel-subtasks.use-case.ts";
import { CancelThreadTaskUseCase } from "../../../src/core/task/commands/cancel-thread-task/cancel-thread-task.use-case.ts";
import { ChargeTaskUseCase } from "../../../src/core/task/commands/charge-task/charge-task.use-case.ts";
import { FailTaskUseCase } from "../../../src/core/task/commands/fail-task/fail-task.use-case.ts";
import { FailTaskRunUseCase } from "../../../src/core/task/commands/fail-task-run/fail-task-run.use-case.ts";
import { NotifyTaskCallerUseCase } from "../../../src/core/task/commands/notify-task-caller/notify-task-caller.use-case.ts";
import { RecordTaskToolCallUseCase } from "../../../src/core/task/commands/record-task-tool-call/record-task-tool-call.use-case.ts";
import { SettleTaskRunUseCase } from "../../../src/core/task/commands/settle-task-run/settle-task-run.use-case.ts";
import { StartTaskRunUseCase } from "../../../src/core/task/commands/start-task-run/start-task-run.use-case.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";

export function setup() {
  const all = new Map<string, any>();
  const log: any[] = [];
  const messages: any[] = [];
  const waits: { approvals: any[]; questions: any[] } = {
    approvals: [],
    questions: [],
  };
  const emitted: any[] = [];
  const held = new Set<string>();

  const tasks: any = {
    create(t: any) {
      const id = t.id ?? `t_${all.size}`;
      const task = {
        ...t,
        id,
        thread: Task.threadOf(id),
        state: "submitted",
        costUsd: 0,
      };
      all.set(id, task);
      return { ...task };
    },
    get: (id: string) => (all.has(id) ? { ...all.get(id) } : null),
    ofThread: (thread: string) => tasks.get(Task.idOf(thread) ?? ""),
    setState(id: string, state: any, opts = {}) {
      Object.assign(all.get(id), { state, ...opts });
      return tasks.get(id);
    },
    move(id: string, state: any, opts?: any) {
      const t = all.get(id);
      return t && Task.canMove(t.state, state)
        ? tasks.setState(id, state, opts)
        : null;
    },
    addCost(id: string, usd: number) {
      all.get(id).costUsd += usd;
    },
    append(taskId: string, type: string, data: any = {}) {
      const e = { taskId, type, data };
      log.push(e);
      return e;
    },
    eventsOfType: (id: string, type: string) =>
      log.filter((e) => e.taskId === id && e.type === type),
    children: (id: string) =>
      [...all.values()].filter((t) => t.parentTaskId === id),
    chain(id: string) {
      const t = tasks.get(id);
      return t ? [t, ...tasks.chain(t.parentTaskId ?? "")] : [];
    },
  };

  const queue: any = {
    maxAttempts: 3,
    enqueue(m: any) {
      const stored = {
        ...m,
        id: `m${messages.length}`,
        status: "queued",
        attempts: 0,
      };
      messages.push(stored);
      return { ...stored };
    },
    get: (id: string) => messages.find((m) => m.id === id) ?? null,
    fail(id: string, error: string) {
      Object.assign(queue.get(id), { status: "failed", error });
    },
    cancelThread(thread: string, _why: string, agent?: string) {
      const hit = messages.filter(
        (m) =>
          m.thread === thread &&
          (agent
            ? m.to === agent && m.status === "queued"
            : m.status === "queued" || m.status === "claimed"),
      );
      for (const m of hit) m.status = "cancelled";
      return hit.map((m) => m.id);
    },
    threadMessages: (thread: string) =>
      messages.filter((m) => m.thread === thread),
  };

  const waiting = (list: any[]) => ({
    pending: () => list.filter((w) => w.status === "pending"),
    dismissThread(thread: string) {
      const hit = list.filter(
        (w) => w.thread === thread && w.status !== "dismissed",
      );
      for (const w of hit) w.status = "dismissed";
      return hit;
    },
  });
  const approvals: any = waiting(waits.approvals);
  const questions: any = waiting(waits.questions);

  const unitOfWork = { run: <T>(work: () => T): T => work() };
  const events: any = {
    emit: (e: any) => emitted.push(e),
    subscribe: () => () => {},
  };
  const holds = { isHeld: (t: { id: string }) => held.has(t.id) };

  const notify = new NotifyTaskCallerUseCase(queue);
  const cancelSubtasks = new CancelSubtasksUseCase(
    tasks,
    queue,
    approvals,
    questions,
  );
  const fail = new FailTaskUseCase(
    tasks,
    queue,
    approvals,
    questions,
    cancelSubtasks,
    notify,
  );
  const charge = new ChargeTaskUseCase(tasks, unitOfWork);

  /** A task in `state`, asked for by the agent `boss` from thread `chat`. */
  const task = (id: string, state = "working", more: object = {}) => {
    tasks.create({
      id,
      agent: "worker",
      requestedBy: "boss",
      replyThread: "chat",
      input: "do it",
      ...more,
    });
    all.get(id).state = state;
    return tasks.get(id) as Task;
  };
  /** A message in the task's thread, already in the queue. */
  const message = (id: string, more: object = {}) => {
    const m = queue.enqueue({
      thread: Task.threadOf(id),
      from: "boss",
      to: "worker",
      kind: "task",
      body: "go",
      hops: 0,
    });
    return Object.assign(queue.get(m.id), more);
  };

  return {
    tasks,
    queue,
    log,
    messages,
    waits,
    emitted,
    held,
    task,
    message,
    notify,
    cancelSubtasks,
    fail,
    charge,
    apply: new ApplyTaskChangesUseCase(
      tasks,
      queue,
      approvals,
      questions,
      cancelSubtasks,
      notify,
    ),
    start: new StartTaskRunUseCase(tasks),
    settle: new SettleTaskRunUseCase(
      tasks,
      queue,
      approvals,
      questions,
      holds,
      charge,
      fail,
      notify,
    ),
    failRun: new FailTaskRunUseCase(
      tasks,
      queue,
      queue,
      unitOfWork,
      events,
      fail,
      notify,
    ),
    cancelThread: new CancelThreadTaskUseCase(
      tasks,
      unitOfWork,
      events,
      cancelSubtasks,
      notify,
    ),
    record: new RecordTaskToolCallUseCase(tasks, queue),
  };
}
