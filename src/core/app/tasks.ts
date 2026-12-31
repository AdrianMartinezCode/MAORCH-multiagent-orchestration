// Tasks ride on the message queue (ADR 0065): a task's work runs as messages
// in its own thread `task:<id>`. This module applies a turn's task ops and a
// cancel of a task's thread, and tells an agent caller what happened.

import type { EventPublisher } from "../../ports/events.ts";
import type { MessageQueue } from "../../ports/store/queue.ts";
import type { Repositories, Transactional } from "../../ports/store/store.ts";
import type { ThreadQueries } from "../../ports/store/thread.ts";
import type { Caller } from "../domain/caller.ts";
import type { Action, Envelope } from "../domain/types.ts";
import { Task } from "../task/domain/model/task.ts";
import type { TaskChange } from "../task/domain/model/task-change.ts";
import {
  callerBody,
  hasInbox,
  taskBody,
} from "../task/domain/model/task-notice.ts";
import type { TaskState } from "../task/domain/model/task-state.ts";
import { type CancelledThread, changed, endThread } from "./dismiss.ts";

/** What the task operations read and write: the queue, tasks, and what waits on the human. */
export type TaskOpsStore = Pick<
  MessageQueue,
  "maxAttempts" | "enqueue" | "get" | "fail" | "cancelThread"
> &
  Transactional &
  Pick<ThreadQueries, "threadMessages"> &
  Pick<Repositories, "tasks" | "questions" | "approvals">;

/** The task a message belongs to, if its thread is a task's. */
export function taskOf(store: TaskOpsStore, message: Envelope): Task | null {
  return store.tasks.ofThread(message.thread);
}

/**
 * Why `actor` may not take a task action, or null. Checked before the gate:
 * which task an action touches is structure, not policy. Only the task's own
 * agent updates it, from inside its thread. Whose task a reply, cancel or read
 * names goes to the gate as a relation (ADR 0090, 0114).
 */
export function taskActionError(
  store: TaskOpsStore,
  action: Action,
  actor: Caller,
  /** The thread the actor acts from; outside callers have none. */
  thread?: string,
): string | null {
  if (action.kind === "update_task") {
    const task = thread === undefined ? null : store.tasks.ofThread(thread);
    if (!task || task.agent !== actor) {
      return "update_task works only on a task you are doing, from its thread";
    }
    return Task.isFinal(task.state) ? `task ${task.id} is ${task.state}` : null;
  }
  if (action.kind === "reply_task") {
    const task = store.tasks.get(action.taskId);
    if (!task) return `no task ${action.taskId}`;
    // A working task takes the reply for its next turn (ADR 0146), unless it
    // waits on the human: a reply cannot stand in for their answer (ADR 0144).
    if (task.state === "working") return whyHumanOnly(store, task, actor);
    if (task.state !== "input-required") {
      return `task ${task.id} is ${task.state}, not waiting for input`;
    }
  }
  // Whose task it is goes to the gate as `cancel_task(Relation)` (ADR 0090).
  if (action.kind === "cancel_task") {
    const task = store.tasks.get(action.taskId);
    if (!task) return `no task ${action.taskId}`;
    if (Task.isFinal(task.state)) return `task ${task.id} is ${task.state}`;
  }
  if (action.kind === "create_task" && action.agent === actor) {
    return "an agent cannot hand a task to itself";
  }
  return null;
}

/**
 * Posts the task's news to an agent caller's inbox, in the thread it asked from.
 * `body` replaces the usual text (the first-timeout notice, ADR 0116).
 */
function notifyCaller(
  store: TaskOpsStore,
  task: Task,
  question?: string,
  body?: string,
): Envelope | null {
  if (!hasInbox(task.requestedBy)) return null;
  return store.enqueue({
    thread: task.replyThread ?? task.thread,
    from: task.agent,
    to: task.requestedBy,
    kind: "reply",
    ...(task.cause && { replyTo: task.cause, cause: task.cause }),
    body: body ?? callerBody(task, question),
    hops: 0,
  });
}

/** Moves a task if the machine allows it; a stale op (the task ended meanwhile) is skipped. */
function move(
  store: TaskOpsStore,
  id: string,
  state: TaskState,
  opts?: { result?: string; error?: string; question?: string },
): Task | null {
  const task = store.tasks.get(id);
  if (!task || !Task.canMove(task.state, state)) return null;
  return store.tasks.setState(id, state, opts);
}

/**
 * Applies a committing turn's task ops. Runs inside the turn's transaction;
 * returns the messages it queued and the threads it cancelled.
 */
export function applyTaskOps(
  store: TaskOpsStore,
  ops: TaskChange[],
): { queued: Envelope[]; cancelled: CancelledThread[] } {
  const queued: Envelope[] = [];
  const cancelled: CancelledThread[] = [];
  const push = (m: Envelope | null) => {
    if (m) queued.push(m);
  };
  const failed: Task[] = [];
  for (const op of ops) {
    if (op.op === "create") {
      const task = store.tasks.create({
        id: op.id,
        agent: op.agent,
        requestedBy: op.requestedBy,
        input: op.input,
        ...(op.replyThread && { replyThread: op.replyThread }),
        ...(op.cause && { cause: op.cause }),
        ...(op.parentTaskId && { parentTaskId: op.parentTaskId }),
        ...(op.budgetUsd !== undefined && { budgetUsd: op.budgetUsd }),
        ...(op.workspace && { workspace: op.workspace }),
        ...(op.team && { team: op.team }),
      });
      push(
        store.enqueue({
          thread: task.thread,
          from: op.requestedBy,
          to: op.agent,
          kind: "task",
          ...(op.cause && { cause: op.cause }),
          ...(op.team && { team: op.team }),
          body: taskBody(task),
          hops: 0,
        }),
      );
    } else if (op.op === "update") {
      const task = move(
        store,
        op.taskId,
        op.state,
        op.state === "completed"
          ? { result: op.message }
          : op.state === "failed"
            ? { error: op.message }
            : { question: op.message },
      );
      if (task?.state === "failed") failed.push(task);
      else if (task) {
        // A message queued for this task's agent will not run: the task is
        // over (ADR 0146). Only those: what the turn sent to others, and the
        // thread's questions and approvals, stay. Done before the notice.
        let body: string | undefined;
        if (task.state === "completed") {
          const ids = store.cancelThread(
            task.thread,
            "task completed",
            task.agent,
          );
          const dropped = ids.length;
          if (dropped > 0) {
            cancelled.push({
              thread: task.thread,
              ids,
              approvals: [],
              questions: [],
            });
            body = `${callerBody(task)}\n\n(${dropped} queued ${dropped === 1 ? "message was" : "messages were"} not delivered: the task had completed.)`;
          }
        }
        push(
          notifyCaller(
            store,
            task,
            op.state === "input-required" ? op.message : undefined,
            body,
          ),
        );
      }
    } else if (op.op === "reply") {
      // A task already working only takes the message, for its next turn (ADR 0146).
      const current = store.tasks.get(op.taskId);
      const task =
        current?.state === "working"
          ? current
          : move(store, op.taskId, "working");
      if (task) {
        store.tasks.append(task.id, "message", {
          from: op.from,
          body: op.message,
          ...(op.via && { via: op.via }),
        });
        push(
          store.enqueue({
            thread: task.thread,
            from: op.from,
            to: task.agent,
            kind: "reply",
            ...(op.cause && { cause: op.cause }),
            body: op.message,
            hops: 0,
          }),
        );
      }
    } else {
      const why = op.reason ?? `canceled by ${op.by}`;
      const task = move(store, op.taskId, "canceled", { error: why });
      if (task) {
        const own = endThread(store, task.thread, why);
        if (changed(own)) cancelled.push(own);
        cancelled.push(...cancelSubtasks(store, task.id, op.reason));
        // Its requester may wait on it (ADR 0090). Only one that cancels it
        // from the thread the result would reach already knows.
        const knows =
          op.by === task.requestedBy && op.thread === task.replyThread;
        if (!knows) push(notifyCaller(store, task));
      }
    }
  }
  // After every op, so a subtask created later in the same turn ends too. The
  // notice goes last, so ending the thread cannot cancel it.
  for (const task of failed) {
    const own = endThread(store, task.thread, task.error ?? "failed");
    if (changed(own)) cancelled.push(own);
    cancelled.push(...cancelSubtasks(store, task.id));
    push(notifyCaller(store, task));
  }
  return { queued, cancelled };
}

/**
 * Cancels every task below `taskId` that is not final, and their queued and
 * running messages (ADR 0090). Their callers are not told: each caller is a
 * task above, which ended too. Runs inside the caller's transaction; returns
 * the threads it cancelled, for the running turns to be aborted.
 */
export function cancelSubtasks(
  store: TaskOpsStore,
  taskId: string,
  /** Their error, instead of `canceled with task <id>`. */
  reason?: string,
): CancelledThread[] {
  const out: CancelledThread[] = [];
  const why = reason ?? `canceled with task ${taskId}`;
  const seen = new Set([taskId]);
  const todo = [...store.tasks.children(taskId)];
  for (let task = todo.shift(); task; task = todo.shift()) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    todo.push(...store.tasks.children(task.id));
    if (Task.isFinal(task.state)) continue;
    move(store, task.id, "canceled", { error: why });
    const ended = endThread(store, task.thread, why);
    if (changed(ended)) out.push(ended);
  }
  return out;
}

/** The oldest question in the thread that waits on the human. */
const pendingQuestionIn = (store: TaskOpsStore, thread: string) =>
  store.questions.pending().find((q) => q.thread === thread);

/** The oldest approval in the thread that waits on the human. */
const pendingApprovalIn = (store: TaskOpsStore, thread: string) =>
  store.approvals.pending().find((a) => a.thread === thread);

/**
 * Why a reply to a working task cannot help: it waits on a question or an
 * approval that only the human answers (ADR 0144), or null.
 */
function whyHumanOnly(
  store: TaskOpsStore,
  task: Task,
  actor: Caller,
): string | null {
  const q = pendingQuestionIn(store, task.thread);
  if (q) {
    const relay = actor.startsWith("external:")
      ? `; relay your human's own answer with answer_question ${q.id}, which they confirm on the page unless they trust this session's relays`
      : "";
    return `task ${task.id} waits on a human question (${q.id}); only the human can answer it, on the page or with \`pnpm cli answer ${q.id} <option>\`${relay}`;
  }
  const a = pendingApprovalIn(store, task.thread);
  return a
    ? `task ${task.id} waits on an approval (${a.id}); only the human decides it, on the page or with \`pnpm cli approve ${a.id}\``
    : null;
}

/**
 * When the human cancels a task's thread (ADR 0058): the task is canceled,
 * an agent caller told, and the tasks below it canceled (ADR 0090). Returns
 * the subtasks' threads it cancelled.
 */
export function taskThreadCancelled(
  store: TaskOpsStore,
  thread: string,
  events?: EventPublisher,
): CancelledThread[] {
  const id = Task.idOf(thread);
  if (!id) return [];
  const { notice, subtasks } = store.transaction(() => {
    const task = move(store, id, "canceled", {
      error: "canceled by the human",
    });
    return {
      notice: task ? notifyCaller(store, task) : null,
      subtasks: cancelSubtasks(store, id),
    };
  });
  if (notice) events?.emit({ type: "message_queued", message: notice });
  return subtasks;
}
