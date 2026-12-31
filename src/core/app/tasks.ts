// Whether a caller may take an action on a task, by the task's own state.

import type { MessageQueue } from "../../ports/store/queue.ts";
import type { Repositories, Transactional } from "../../ports/store/store.ts";
import type { ThreadQueries } from "../../ports/store/thread.ts";
import type { Caller } from "../domain/caller.ts";
import type { Action } from "../domain/types.ts";
import { Task } from "../task/domain/model/task.ts";

/** What the task operations read and write: the queue, tasks, and what waits on the human. */
export type TaskOpsStore = Pick<
  MessageQueue,
  "maxAttempts" | "enqueue" | "get" | "fail" | "cancelThread"
> &
  Transactional &
  Pick<ThreadQueries, "threadMessages"> &
  Pick<Repositories, "tasks" | "questions" | "approvals">;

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
