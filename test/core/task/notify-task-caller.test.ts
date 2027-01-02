import { expect, it } from "vitest";
import { NotifyTaskCallerCommand } from "../../../src/core/task/commands/notify-task-caller/notify-task-caller.command.ts";
import { setup } from "./setup.ts";

it.each([
  ["a completion", "completed", undefined, undefined],
  ["a failure", "failed", undefined, undefined],
  ["a cancel", "canceled", undefined, undefined],
  ["a question", "input-required", "which one?", undefined],
  ["a custom body", "working", undefined, "first timeout"],
] as const)(
  "says nothing of %s when the task does not notify its caller",
  (_name, state, question, body) => {
    const s = setup();
    const task = s.task("a", state, { notifiesCaller: false });
    const out = s.notify.execute(
      new NotifyTaskCallerCommand(task, question, body),
    );
    expect(out).toBeNull();
    expect(s.queue.messages).toEqual([]);
  },
);

it("posts the news to an agent caller's reply thread", () => {
  const s = setup();
  const task = s.task("a", "completed", { cause: "c1" });
  const out = s.notify.execute(
    new NotifyTaskCallerCommand(task, undefined, "news"),
  );
  expect(out).toMatchObject({
    thread: "chat",
    from: "worker",
    to: "boss",
    kind: "reply",
    replyTo: "c1",
    cause: "c1",
    body: "news",
  });
});
