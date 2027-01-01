import { expect, it } from "vitest";
import type { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskEvent } from "../../../src/core/task/domain/model/task-event.ts";
import { CheckKeptAfterTimeoutQuery } from "../../../src/core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.query.ts";
import { CheckKeptAfterTimeoutUseCase } from "../../../src/core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.use-case.ts";

const kept = (state: string, ...events: string[]) =>
  new CheckKeptAfterTimeoutUseCase(
    { execute: () => ({ id: "x", state }) as Task },
    {
      execute: ({ type }) =>
        events.includes(type) ? [{ type } as TaskEvent] : [],
    },
  ).execute(new CheckKeptAfterTimeoutQuery("task:x"));

it("keeps the folder of a failed task that timed out or stalled", () => {
  expect(kept("failed", "run.timeout")).toBe(true);
  expect(kept("failed", "run.stalled")).toBe(true);
});

it("keeps nothing for another failure, or a task that did not fail", () => {
  expect(kept("failed")).toBe(false);
  expect(kept("completed", "run.timeout")).toBe(false);
});
