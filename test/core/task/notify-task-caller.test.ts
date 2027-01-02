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

it.each([
  ["completed", { result: "3 servers are up." }, "completed:\n\n3 servers"],
  ["failed", { error: "no money" }, "failed: no money"],
  ["canceled", {}, "was canceled."],
] as const)(
  "tells the conversation that a human's task came from that it %s",
  (state, extra, news) => {
    const s = setup();
    const task = s.task("a", state, {
      ...extra,
      requestedBy: "human",
      replyThread: "chat",
      cause: "c1",
    });
    const out = s.notify.execute(new NotifyTaskCallerCommand(task));
    expect(out).toMatchObject({
      thread: "chat",
      from: "server",
      to: "worker",
      kind: "tell",
      cause: "c1",
    });
    expect(out?.body).toContain(`Task ${task.id} (worker)`);
    expect(out?.body).toContain(news);
    expect(out?.body).toContain("end your turn");
  },
);

it("does not tell that conversation of a question to the human", () => {
  const s = setup();
  const task = s.task("a", "input-required", {
    requestedBy: "human",
    replyThread: "chat",
  });
  expect(
    s.notify.execute(new NotifyTaskCallerCommand(task, "which?")),
  ).toBeNull();
});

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
