// Shared setup for tests about pending approvals and questions in task trees.

import type { Caller } from "../src/core/shared/caller.ts";
import type { Repositories } from "../src/main/repositories.ts";
import { requestApproval } from "./support/seed-approval.ts";
import { seedQuestion } from "./support/seed-question.ts";
import { moveTask, seedTask } from "./support/seed-task.ts";

/** A working task, with no message queued: it waits on the human. */
export function waitingTask(
  store: Repositories,
  id: string,
  by: Caller,
  parent?: string,
) {
  seedTask(store.tasks, {
    id,
    agent: `agent-${id}`,
    requestedBy: by,
    input: "work",
    ...(parent && { parentTaskId: parent, replyThread: `task:${parent}` }),
  });
  return moveTask(store.tasks, id, "working");
}

/** A pending approval in `thread`, asked by a turn on a finished message. */
export function pendingApproval(
  store: Repositories,
  thread: string,
  agent = "worker",
) {
  return requestApproval(store.approvals, {
    agent,
    thread,
    messageId: `m-${thread}`,
    action: "tool:Bash",
    args: { command: "git push" },
    key: `key-${thread}-${agent}`,
    rule: "test_ask/0",
  }).approval;
}

export function pendingQuestion(
  store: Repositories,
  thread: string,
  id = "q1",
) {
  return seedQuestion(store.questions, {
    id,
    agent: "worker",
    thread,
    messageId: `m-${thread}`,
    question: "Which one?",
    options: [],
    multiple: false,
  });
}
