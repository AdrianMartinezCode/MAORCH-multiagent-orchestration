// The texts a task's messages carry, and who gets a notice.
import { SERVER_SENDER } from "../../../message/domain/model/message.ts";
import { type Caller, isEvalCaller } from "../../../shared/caller.ts";
import { isExternal } from "../../../shared/external-name.ts";
import type { Task } from "./task.ts";

/** Callers that hear back through their inbox: agents, not the human, outside sessions or eval runs (ADR 0162), nor the server. */
export const hasInbox = (caller: Caller) =>
  caller !== "human" &&
  caller !== SERVER_SENDER &&
  !isExternal(caller) &&
  !isEvalCaller(caller);

/**
 * Whether the one who cancels a task already knows: only its requester, from the
 * thread the result would reach. Anyone else is told, since the requester may
 * wait on it (ADR 0090).
 */
export const knowsOfCancel = (
  task: Task,
  by: Caller,
  thread: string | undefined,
): boolean => by === task.requestedBy && thread === task.replyThread;

/** The header of a task's first message, and the pattern that recognises it. */
const taskHeader = (task: Task) =>
  `Task ${task.id} from ${task.requestedBy}:\n\n`;
const TASK_HEADER = /^Task t_\w+ from \S+:\n\n/;

/**
 * The first message of a task, as its agent reads it. A named folder is shown
 * so the agent can name it again in the tasks it creates (ADR 0076).
 */
export const taskBody = (task: Task) =>
  `${taskHeader(task)}${
    task.workspace ? `Workspace: ${task.workspace}\n\n` : ""
  }${task.input}`;

/** A message body without the header of `taskBody`. */
export const withoutTaskHeader = (body: string): string =>
  body.replace(TASK_HEADER, "");

/** What an agent caller reads after the first timeout. */
export const resumedBody = (task: Task, error: string): string =>
  `Task ${task.id} (${task.agent}) timed out (${error}) and was resumed once. Nothing to do; it fails if it times out again.`;

/** The commits of a task's branch that its base does not have. */
export type TaskBranch = {
  branch: string;
  /** `<short sha> <subject>`, newest first: the ones listed. */
  commits: string[];
  /** All of them, listed or not. */
  total: number;
};

/**
 * The error a task fails with after its second timeout. It starts with
 * `timed out twice: <error>`; the branch, if any, follows it.
 */
export const timedOutTwice = (
  error: string,
  work: TaskBranch | null = null,
): string => {
  const head = `timed out twice: ${error}`;
  if (!work) return head;
  const { branch, commits, total } = work;
  const more = total - commits.length;
  return [
    head,
    `Branch ${branch} has ${total} commit${total === 1 ? "" : "s"} its base does not have:`,
    ...commits.map((commit) => `- ${commit}`),
    ...(more > 0 ? [`and ${more} more`] : []),
  ].join("\n");
};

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
