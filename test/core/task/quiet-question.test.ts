// A quiet question to the caller of a task, over fakes: asked, answered, and
// the turns around it.
import { expect, it } from "vitest";
import { ListPendingApprovalsUseCase } from "../../../src/core/approval/queries/list-pending-approvals/list-pending-approvals.use-case.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { FailTaskRunCommand } from "../../../src/core/task/commands/fail-task-run/fail-task-run.command.ts";
import { SettleTaskRunCommand } from "../../../src/core/task/commands/settle-task-run/settle-task-run.command.ts";
import { StartTaskRunCommand } from "../../../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { TaskWaitsOnAnswerError } from "../../../src/core/task/domain/errors/task-waits-on-answer.error.ts";
import { CheckTaskActionQuery } from "../../../src/core/task/queries/check-task-action/check-task-action.query.ts";
import { CheckTaskActionUseCase } from "../../../src/core/task/queries/check-task-action/check-task-action.use-case.ts";
import { setup } from "./quiet-setup.ts";

it("moves the task to input-required, marks the event quiet and notifies the caller", () => {
  const s = setup();
  const { queued } = s.ask();
  expect(s.state()).toBe("input-required");
  expect(s.tasks.eventsOfType("a", "task.state").at(-1)?.data).toMatchObject({
    state: "input-required",
    quiet: true,
  });
  expect(queued.map((m) => m.to)).toEqual(["boss"]);
});

it("refuses a quiet ask on a task that is not working", () => {
  const s = setup();
  s.apply({
    op: "update",
    taskId: "a",
    state: "input-required",
    message: "?",
  });
  expect(() => s.ask()).toThrow();
  s.task("a", "completed");
  expect(() => s.ask()).toThrow();
  expect(s.state()).toBe("completed");
});

it("takes a reply to a quiet question without queuing anything for the agent", () => {
  const s = setup();
  s.ask();
  const { queued } = s.reply("yes", "web");
  expect(s.state()).toBe("working");
  expect(s.tasks.eventsOfType("a", "message").map((e) => e.data)).toEqual([
    { from: "boss", body: "yes", via: "web", answers: expect.any(Number) },
  ]);
  expect(queued).toEqual([]);
  expect(s.toAgent()).toEqual([]);
  expect(s.find()).toMatchObject({
    question: "which?",
    open: false,
    reply: { from: "boss", message: "yes", via: "web", at: expect.any(String) },
  });
});

it("still queues the reply to an ordinary question asked after a quiet one", () => {
  const s = setup();
  s.ask();
  s.reply("quietly");
  s.apply({
    op: "update",
    taskId: "a",
    state: "input-required",
    message: "?",
  });
  const { queued } = s.reply("aloud");
  expect(queued.map((m) => [m.to, m.body])).toEqual([["worker", "aloud"]]);
});

it("stays input-required when the turn that asked quietly settles, until the reply", () => {
  const s = setup();
  const m = s.message("a");
  s.start.execute(new StartTaskRunCommand(m));
  s.ask();
  Object.assign(m, { status: "done" });
  s.settle.execute(new SettleTaskRunCommand(m, "worker", "answer"));
  expect(s.state()).toBe("input-required");
  expect(s.find()).toMatchObject({ open: true });
  const { queued } = s.reply();
  expect(s.state()).toBe("working");
  expect(queued).toEqual([]);
});

it("stays input-required when a turn starts while a quiet question is open", () => {
  const s = setup();
  s.ask();
  s.start.execute(new StartTaskRunCommand(s.message("a")));
  expect(s.state()).toBe("input-required");
  expect(s.find()).toMatchObject({ open: true });
});

it("does not fail a task with an open quiet question when a turn fails", () => {
  const s = setup();
  const m = s.message("a");
  s.start.execute(new StartTaskRunCommand(m));
  s.ask();
  s.failRun.execute(new FailTaskRunCommand(m, "failed", "boom"));
  expect(s.state()).toBe("input-required");
  expect(s.find()).toMatchObject({ open: true });
});

it("closes the quiet question without a reply when the task is canceled", () => {
  const s = setup();
  s.ask();
  s.apply({ op: "cancel", taskId: "a", by: "boss" });
  expect(s.state()).toBe("canceled");
  expect(s.find()).toMatchObject({ open: false });
  expect(s.find()?.reply).toBeUndefined();
});

it("refuses the agent's own update while a quiet question is open, except failed", () => {
  const s = setup();
  s.ask();
  const check = new CheckTaskActionUseCase(
    s.tasks,
    new ListPendingApprovalsUseCase(s.approvals),
    new ListPendingQuestionsUseCase(s.questions),
    s.holds,
  );
  const update = (state: "input-required" | "completed" | "failed") => () =>
    check.execute(
      new CheckTaskActionQuery(
        { kind: "update_task", state, message: "m" },
        "worker",
        s.thread,
      ),
    );
  expect(update("input-required")).toThrow(TaskWaitsOnAnswerError);
  expect(update("completed")).toThrow(TaskWaitsOnAnswerError);
  expect(update("failed")).not.toThrow();
});

it.each(["input-required", "completed"] as const)(
  "drops a held %s update at commit and tells the agent it waits for an answer",
  (state) => {
    const s = setup();
    s.ask();
    const before = s.tasks.get("a");
    const events = s.tasks.eventsOfType("a", "task.state").length;
    const { queued } = s.apply({
      op: "update",
      taskId: "a",
      state,
      message: "m",
    });
    expect(s.tasks.get("a")).toEqual(before);
    expect(s.tasks.eventsOfType("a", "task.state")).toHaveLength(events);
    // From the server, so the agent does not take it for a person.
    expect(queued.map((m) => [m.from, m.to, m.kind])).toEqual([
      ["server", "worker", "tell"],
    ]);
    expect(queued[0]?.body).toMatch(/waits for an answer/);
    expect(s.find()).toMatchObject({ question: "which?", open: true });
  },
);
