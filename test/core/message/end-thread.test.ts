import { expect, it } from "vitest";
import { EndThreadCommand } from "../../../src/core/message/commands/end-thread/end-thread.command.ts";
import { EndThreadUseCase } from "../../../src/core/message/commands/end-thread/end-thread.use-case.ts";
import type { DismissThreadWaitsPort } from "../../../src/core/message/ports/in/dismiss-thread-waits.port.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { waitsSetup } from "./setup.ts";

function setup() {
  const s = waitsSetup();
  const queue = new InMemoryMessageQueue();
  return { ...s, queue, end: new EndThreadUseCase(queue, s.dismissWaits) };
}

it("stops the thread's queued and claimed messages with the reason and dismisses its waits", () => {
  const s = setup();
  s.queue.messages.push(
    aMessage({ id: "queued" }),
    aMessage({ id: "claimed", status: "claimed" }),
    aMessage({ id: "done", status: "done" }),
    aMessage({ id: "other", thread: "elsewhere" }),
  );
  s.approvals.add(anApproval());
  s.questions.insert(aQuestion());
  const out = s.end.execute(new EndThreadCommand("chat", "stop"));
  expect(out.thread).toBe("chat");
  expect(out.ids).toEqual(["queued", "claimed"]);
  expect(out.approvals.map((a) => [a.id, a.reason])).toEqual([
    ["a1", "dismissed: stop"],
  ]);
  expect(out.questions.map((q) => q.id)).toEqual(["q1"]);
  expect(s.queue.get("queued")?.lastError).toBe("stop");
  expect(s.queue.get("claimed")?.lastError).toBe("stop");
  expect(s.queue.get("done")?.status).toBe("done");
  expect(s.queue.get("other")?.status).toBe("queued");
});

it("stops the messages before it dismisses the waits", () => {
  const queue = new InMemoryMessageQueue();
  queue.messages.push(aMessage());
  const seen: (string | undefined)[] = [];
  const dismissWaits: DismissThreadWaitsPort = {
    execute: () => {
      seen.push(queue.get("m1")?.status);
      return { approvals: [], questions: [] };
    },
  };
  new EndThreadUseCase(queue, dismissWaits).execute(
    new EndThreadCommand("chat", "stop"),
  );
  expect(seen).toEqual(["failed"]);
});
