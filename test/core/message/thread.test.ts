import { describe, expect, it } from "vitest";
import { CANCELLED } from "../../../src/core/message/domain/model/message.ts";
import {
  type FailedMessage,
  type FinishedMessage,
  threadFailed,
  threadStopped,
  threadTitle,
} from "../../../src/core/message/domain/model/thread.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import {
  taskBody,
  withoutTaskHeader,
} from "../../../src/core/task/domain/model/task-notice.ts";
import {
  type ThreadHistory,
  threadHistories,
} from "../../support/thread-histories.ts";

const failedOf = (history: ThreadHistory): FailedMessage[] =>
  history.messages.flatMap((m) =>
    m.status === "failed"
      ? [
          {
            seq: m.seq,
            to: m.to,
            lastError: m.lastError,
            updatedAt: m.updatedAt,
          },
        ]
      : [],
  );

const finishedOf = (history: ThreadHistory): FinishedMessage[] =>
  history.messages.flatMap((m) =>
    m.status === "done"
      ? [{ seq: m.seq, to: m.to, createdAt: m.createdAt }]
      : [],
  );

describe("CANCELLED", () => {
  it("is exported by the message model", () => {
    expect(CANCELLED).toBe("cancelled by the human");
  });
});

describe("threadFailed", () => {
  it.each(threadHistories)("$name: $failed", (history) => {
    expect(
      threadFailed(history.taskStates, failedOf(history), finishedOf(history)),
    ).toBe(history.failed);
  });
});

describe("threadStopped", () => {
  it.each(threadHistories)("$name: $stopped", (history) => {
    expect(threadStopped(failedOf(history), finishedOf(history))).toBe(
      history.stopped,
    );
  });
});

describe("threadTitle", () => {
  it.each([
    [
      "strips the task header",
      "Task t_ab12 from human:\n\nFix the flaky test\nmore",
      null,
      "Fix the flaky test",
    ],
    [
      "takes the task's input over the first body",
      "Yes, go ahead with the second option",
      "Survey queue designs\nwith detail",
      "Survey queue designs",
    ],
    [
      "titles a workflow run by its request",
      "Task t_wf1 from human:\n\nWorkflow: dev-change\nAdd rate limiting",
      "Workflow: dev-change\nAdd rate limiting to the greeting API\nmore detail",
      "Add rate limiting to the greeting API",
    ],
    [
      "takes the first line of a plain body",
      "Hello there\nsecond line",
      null,
      "Hello there",
    ],
    [
      "skips leading whitespace of the first body",
      "\n\n   Hello there\nsecond line",
      null,
      "Hello there",
    ],
    [
      "skips leading whitespace of the task's input",
      "Hi",
      "\n  Survey queue designs\nwith detail",
      "Survey queue designs",
    ],
  ])("%s", (_name, firstBody, taskInput, title) => {
    expect(threadTitle(firstBody, taskInput)).toBe(title);
  });
});

describe("withoutTaskHeader", () => {
  const task = (workspace?: string) =>
    Task.create(
      {
        id: "t_ab12",
        agent: "builder",
        requestedBy: "human",
        input: "Fix the flaky test\nmore",
        ...(workspace && { workspace }),
      },
      "2026-01-01T10:00:00.000Z",
    );

  it("leaves the input of a task without a workspace", () => {
    expect(withoutTaskHeader(taskBody(task()))).toBe(
      "Fix the flaky test\nmore",
    );
  });

  it("keeps the Workspace line, which is not part of the header", () => {
    expect(withoutTaskHeader(taskBody(task("/home/me/repo")))).toBe(
      "Workspace: /home/me/repo\n\nFix the flaky test\nmore",
    );
  });
});
