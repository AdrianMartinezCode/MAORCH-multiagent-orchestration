import { describe, expect, it } from "vitest";
import { SendMessageCommand } from "../../../src/core/message/commands/send-message/send-message.command.ts";
import type { SendMessagePort } from "../../../src/core/message/ports/in/send-message.port.ts";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import type { ApplyTaskChangesPort } from "../../../src/core/task/ports/in/apply-task-changes.port.ts";
import { TellRunStarterCommand } from "../../../src/features/evals/commands/tell-run-starter/tell-run-starter.command.ts";
import { TellRunStarterUseCase } from "../../../src/features/evals/commands/tell-run-starter/tell-run-starter.use-case.ts";
import { aMessage } from "../fakes/a-message.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { FakeEvalRuns, FakeUseCase } from "./fakes.ts";

function setup(thread?: string) {
  const evalRuns = new FakeEvalRuns();
  if (thread) evalRuns.addWait({ runId: "e_1", thread, agent: "lead" });
  const apply = new FakeUseCase<
    Parameters<ApplyTaskChangesPort["execute"]>[0],
    ReturnType<ApplyTaskChangesPort["execute"]>
  >(() => ({ queued: [aMessage({ id: "reply" })], cancelled: [] }));
  const send = new FakeUseCase<
    Parameters<SendMessagePort["execute"]>[0],
    ReturnType<SendMessagePort["execute"]>
  >(() => aMessage({ id: "sent" }));
  const events = new RecordingEvents();
  const useCase = new TellRunStarterUseCase(
    evalRuns,
    apply,
    send,
    new ImmediateUnitOfWork(),
    events,
  );
  const tell = () =>
    useCase.execute(new TellRunStarterCommand("e_1", "it ended"));
  return { tell, evalRuns, apply, send, events };
}

describe("TellRunStarterUseCase", () => {
  it("replies to the task of the waiting thread and announces it once", () => {
    const s = setup("task:t_9");
    s.tell();
    s.tell();
    expect(s.apply.asked).toEqual([
      new ApplyTaskChangesCommand([
        { op: "reply", taskId: "t_9", from: "evals:e_1", message: "it ended" },
      ]),
    ]);
    expect(s.events.emitted).toEqual([
      { type: "message_queued", message: aMessage({ id: "reply" }) },
    ]);
    expect(s.evalRuns.waits()).toEqual([]);
  });

  it("sends the agent a message for a thread that is no task's", () => {
    const s = setup("chat");
    s.tell();
    expect(s.send.asked).toEqual([
      new SendMessageCommand({
        thread: "chat",
        from: "evals:e_1",
        to: "lead",
        kind: "reply",
        body: "it ended",
        hops: 0,
      }),
    ]);
    expect(s.apply.asked).toEqual([]);
    expect(s.events.emitted).toHaveLength(1);
  });

  it("tells nobody when the run has no wait", () => {
    const s = setup();
    s.tell();
    expect([s.apply.asked, s.send.asked, s.events.emitted]).toEqual([
      [],
      [],
      [],
    ]);
  });
});
