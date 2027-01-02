// Whether a task may be handed, updated, answered or cancelled, by the task's
// own state: why not, or null. Which task a reply, cancel or read names goes to
// the gate as a relation (ADR 0090, 0114).

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import type { Caller } from "../../../shared/caller.ts";
import type { DomainError } from "../../../shared/domain.error.ts";
import { NotTaskAgentError } from "../errors/not-task-agent.error.ts";
import { SelfTaskError } from "../errors/self-task.error.ts";
import { TaskStateError } from "../errors/task-state.error.ts";
import { TaskWaitsOnAnswerError } from "../errors/task-waits-on-answer.error.ts";
import { TaskWaitsOnHumanError } from "../errors/task-waits-on-human.error.ts";
import { Task } from "./task.ts";
import { openQuietQuestion, type TaskEvent } from "./task-event.ts";

export function createRefusal(
  agent: AgentId,
  actor: Caller,
): DomainError | null {
  return agent === actor ? new SelfTaskError() : null;
}

/** `task` is the one of the actor's thread: only its own agent updates it. */
export function updateRefusal(
  task: Task | null,
  actor: Caller,
): DomainError | null {
  if (!task || task.agent !== actor) return new NotTaskAgentError();
  return Task.isFinal(task.state)
    ? new TaskStateError(task.id, task.state)
    : null;
}

/**
 * A task waiting on a quiet question is neither asked about again nor completed
 * by its agent, which may still fail it. `events` holds its `task.state` events.
 */
export function quietRefusal(
  taskId: string,
  state: "input-required" | "completed" | "failed",
  events: readonly TaskEvent[],
): DomainError | null {
  return state !== "failed" && openQuietQuestion(events) !== undefined
    ? new TaskWaitsOnAnswerError(taskId)
    : null;
}

/**
 * A working task takes the reply for its next turn (ADR 0146), unless it waits
 * on the human: a reply cannot stand in for their answer (ADR 0144). `waits`
 * holds the ids of what is pending in the task's thread.
 */
export function replyRefusal(
  task: Task,
  actor: Caller,
  waits: { question?: string; approval?: string },
): DomainError | null {
  if (task.state === "input-required") return null;
  if (task.state !== "working") {
    return new TaskStateError(task.id, task.state, "input");
  }
  const { question, approval } = waits;
  if (question !== undefined) {
    const wait = { kind: "question" as const, id: question };
    return new TaskWaitsOnHumanError(task.id, wait, actor);
  }
  if (approval !== undefined) {
    const wait = { kind: "approval" as const, id: approval };
    return new TaskWaitsOnHumanError(task.id, wait, actor);
  }
  return null;
}
