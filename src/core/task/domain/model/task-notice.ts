// The texts a task's messages carry, and who gets a notice.
import type { Caller } from "../../../domain/caller.ts";
import type { Task } from "./task.ts";

/** Callers that hear back through their inbox: agents, not the human, outside sessions or eval runs (ADR 0162). */
export const hasInbox = (caller: Caller) =>
  caller !== "human" &&
  !caller.startsWith("external:") &&
  !caller.startsWith("evals:");

/**
 * The first message of a task, as its agent reads it. A named folder is shown
 * so the agent can name it again in the tasks it creates (ADR 0076).
 */
export const taskBody = (task: Task) =>
  `Task ${task.id} from ${task.requestedBy}:\n\n${
    task.workspace ? `Workspace: ${task.workspace}\n\n` : ""
  }${task.input}`;

/** What the caller reads when the task asks or ends. */
export function callerBody(task: Task, question?: string): string {
  const head = `Task ${task.id} (${task.agent})`;
  if (question !== undefined) {
    return `${head} needs input:\n\n${question}\n\nAnswer with reply_task("${task.id}", ...).`;
  }
  if (task.state === "completed") {
    return `${head} completed:\n\n${task.result ?? ""}`;
  }
  if (task.state === "failed") return `${head} failed: ${task.error ?? ""}`;
  return `${head} was ${task.state}.`;
}
