import { expect, it } from "vitest";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { setup } from "./setup.ts";

it("creates a task at the clock's time, recording it as submitted", () => {
  const s = setup();
  const at = "2030-01-01T00:00:00.000Z";
  s.clock.time = Date.parse(at);
  s.apply.execute(
    new ApplyTaskChangesCommand([
      {
        op: "create",
        id: "b",
        agent: "helper",
        requestedBy: "worker",
        input: "sub",
      },
    ]),
  );
  expect(s.tasks.get("b")).toMatchObject({ createdAt: at, updatedAt: at });
  expect(
    s.tasks.events("b").map((e) => ({ type: e.type, data: e.data })),
  ).toEqual([{ type: "task.state", data: { state: "submitted" } }]);
});

it("marks a task tainted on create or by a taint change, and only then", () => {
  const s = setup();
  s.task("a");
  const create = {
    op: "create",
    agent: "helper",
    requestedBy: "worker",
    input: "sub",
  } as const;
  s.apply.execute(
    new ApplyTaskChangesCommand([
      { ...create, id: "b", tainted: true },
      { ...create, id: "c" },
      { op: "taint", taskId: "a" },
    ]),
  );
  expect(["a", "b", "c"].map((id) => s.tasks.get(id)?.tainted)).toEqual([
    true,
    true,
    undefined,
  ]);
});

it("ends failed tasks after all changes, with the notice last", () => {
  const s = setup();
  s.task("a");
  const out = s.apply.execute(
    new ApplyTaskChangesCommand([
      { op: "update", taskId: "a", state: "failed", message: "broke" },
      {
        op: "create",
        id: "b",
        agent: "helper",
        requestedBy: "worker",
        input: "sub",
        parentTaskId: "a",
        replyThread: "task:a",
      },
    ]),
  );
  expect(out.queued.map((m) => m.to)).toEqual(["helper", "boss"]);
  expect(s.tasks.get("b")?.state).toBe("canceled");
  expect(out.cancelled.map((c) => c.thread)).toEqual(["task:b"]);
  expect(s.queue.get(out.queued[1]?.id ?? "")?.status).toBe("queued");
});

it("cancels only its own agent's queued messages on completion and says so", () => {
  const s = setup();
  s.task("a");
  const own = s.message("a");
  const other = s.message("a", { to: "helper" });
  const out = s.apply.execute(
    new ApplyTaskChangesCommand([
      { op: "update", taskId: "a", state: "completed", message: "done" },
    ]),
  );
  // The queue marks a cancelled message `failed`, with why.
  expect(own).toMatchObject({ status: "failed", lastError: "task completed" });
  expect(other.status).toBe("queued");
  expect(out.cancelled).toEqual([
    { thread: "task:a", ids: [own.id], approvals: [], questions: [] },
  ]);
  expect(out.queued[0]?.body).toContain(
    "(1 queued message was not delivered: the task had completed.)",
  );
});

it("creates a task with the change's requestedBudgetUsd", () => {
  const s = setup();
  s.apply.execute(
    new ApplyTaskChangesCommand([
      {
        op: "create",
        id: "b",
        agent: "helper",
        requestedBy: "worker",
        input: "sub",
        budgetUsd: 2,
        requestedBudgetUsd: 4,
      },
    ]),
  );
  expect(s.tasks.get("b")).toMatchObject({
    budgetUsd: 2,
    requestedBudgetUsd: 4,
  });
});

it("creates a task with the change's effort and notifiesCaller", () => {
  const s = setup();
  s.apply.execute(
    new ApplyTaskChangesCommand([
      {
        op: "create",
        id: "b",
        agent: "helper",
        requestedBy: "worker",
        input: "sub",
        effort: "high",
        notifiesCaller: false,
      },
    ]),
  );
  expect(s.tasks.get("b")).toMatchObject({
    effort: "high",
    notifiesCaller: false,
  });
});

it.each(["completed", "input-required", "failed"] as const)(
  "moves a task that does not notify its caller to %s, queueing nothing",
  (state) => {
    const s = setup();
    s.task("a", "working", { notifiesCaller: false });
    const out = s.apply.execute(
      new ApplyTaskChangesCommand([
        { op: "update", taskId: "a", state, message: "news" },
      ]),
    );
    expect(s.tasks.get("a")?.state).toBe(state);
    expect(s.tasks.events("a")).toMatchObject([
      { type: "task.state", data: { state } },
    ]);
    expect(out.queued).toEqual([]);
    expect(s.queue.messages).toEqual([]);
  },
);

it("does not tell a caller who cancels from the reply thread", () => {
  const s = setup();
  s.task("a");
  const out = s.apply.execute(
    new ApplyTaskChangesCommand([
      { op: "cancel", taskId: "a", by: "boss", thread: "chat" },
    ]),
  );
  expect(s.tasks.get("a")?.state).toBe("canceled");
  expect(out.queued).toEqual([]);
});
