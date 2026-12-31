import { expect, it } from "vitest";
import { NotifyTaskCallerCommand } from "../../../src/core/task/commands/notify-task-caller/notify-task-caller.command.ts";
import { setup } from "./fakes.ts";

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
