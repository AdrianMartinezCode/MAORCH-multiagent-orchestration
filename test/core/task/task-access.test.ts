import { describe, expect, it } from "vitest";
import type { DomainError } from "../../../src/core/shared/domain.error.ts";
import { NotTaskAgentError } from "../../../src/core/task/domain/errors/not-task-agent.error.ts";
import { SelfTaskError } from "../../../src/core/task/domain/errors/self-task.error.ts";
import { TaskStateError } from "../../../src/core/task/domain/errors/task-state.error.ts";
import { TaskWaitsOnHumanError } from "../../../src/core/task/domain/errors/task-waits-on-human.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import {
  createRefusal,
  replyRefusal,
  updateRefusal,
} from "../../../src/core/task/domain/model/task-access.ts";
import { aTask } from "../fakes/a-task.ts";

const { cancelRefusal } = Task;

function refused(
  error: DomainError | null,
  type: new (...args: never[]) => DomainError,
  message: string,
) {
  expect(error).toBeInstanceOf(type);
  expect(error).toHaveProperty("kind", "invalid");
  expect(error).toHaveProperty("message", message);
}

const notYours =
  "update_task works only on a task you are doing, from its thread";

describe("updateRefusal", () => {
  it("lets the task's own agent update an open task", () => {
    expect(updateRefusal(aTask(), "worker")).toBeNull();
  });

  it("refuses no task and another agent's task", () => {
    refused(updateRefusal(null, "worker"), NotTaskAgentError, notYours);
    refused(updateRefusal(aTask(), "boss"), NotTaskAgentError, notYours);
  });

  it("refuses a final task", () => {
    const task = aTask({ state: "failed" });
    refused(
      updateRefusal(task, "worker"),
      TaskStateError,
      "task t_1 is failed",
    );
  });
});

describe("replyRefusal", () => {
  const onQuestion =
    "task t_1 waits on a human question (q1); only the human can answer it, on the page or with `pnpm cli answer q1 <option>`";
  const onApproval =
    "task t_1 waits on an approval (a1); only the human decides it, on the page or with `pnpm cli approve a1`";

  it("lets a reply reach a task that waits for input or just works", () => {
    const waiting = aTask({ state: "input-required" });
    expect(replyRefusal(waiting, "boss", { question: "q1" })).toBeNull();
    expect(replyRefusal(aTask(), "boss", {})).toBeNull();
  });

  it("refuses a task that is not waiting for input", () => {
    refused(
      replyRefusal(aTask({ state: "completed" }), "boss", {}),
      TaskStateError,
      "task t_1 is completed, not waiting for input",
    );
    refused(
      replyRefusal(aTask({ state: "submitted" }), "boss", {}),
      TaskStateError,
      "task t_1 is submitted, not waiting for input",
    );
  });

  it("refuses a working task that waits on a question, before an approval", () => {
    const waits = { question: "q1", approval: "a1" };
    refused(
      replyRefusal(aTask(), "boss", waits),
      TaskWaitsOnHumanError,
      onQuestion,
    );
  });

  it("refuses a working task that waits on an approval", () => {
    refused(
      replyRefusal(aTask(), "external:x", { approval: "a1" }),
      TaskWaitsOnHumanError,
      onApproval,
    );
  });

  it("tells only an outside session how to relay the answer", () => {
    refused(
      replyRefusal(aTask(), "external:x", { question: "q1" }),
      TaskWaitsOnHumanError,
      `${onQuestion}; relay your human's own answer with answer_question q1, which they confirm on the page unless they trust this session's relays`,
    );
  });
});

describe("cancelRefusal", () => {
  it("lets an open task be cancelled", () => {
    expect(cancelRefusal(aTask())).toBeNull();
  });

  it("refuses a final task", () => {
    const task = aTask({ state: "canceled" });
    refused(cancelRefusal(task), TaskStateError, "task t_1 is canceled");
  });
});

describe("createRefusal", () => {
  it("lets a task be handed to another agent", () => {
    expect(createRefusal("worker", "boss")).toBeNull();
  });

  it("refuses a task handed to oneself", () => {
    refused(
      createRefusal("boss", "boss"),
      SelfTaskError,
      "an agent cannot hand a task to itself",
    );
  });
});
