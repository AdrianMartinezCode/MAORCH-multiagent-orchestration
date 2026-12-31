import { expect, it } from "vitest";
import { AnnounceEndedThreadsCommand } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import { AnnounceEndedThreadsUseCase } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";

function setup() {
  const events = new RecordingEvents();
  return { events, announce: new AnnounceEndedThreadsUseCase(events) };
}

it("publishes each thread in order: its stopped messages, then approvals, then questions", () => {
  const s = setup();
  const first = anApproval({ id: "a1" });
  const second = anApproval({ id: "a2" });
  const question = aQuestion({ id: "q1" });
  const other = aQuestion({ id: "q2", thread: "elsewhere" });
  s.announce.execute(
    new AnnounceEndedThreadsCommand([
      {
        thread: "chat",
        ids: ["m1", "m2"],
        approvals: [first, second],
        questions: [question],
      },
      { thread: "elsewhere", ids: ["m3"], approvals: [], questions: [other] },
    ]),
  );
  expect(s.events.emitted).toEqual([
    { type: "thread_cancelled", thread: "chat", messageIds: ["m1", "m2"] },
    { type: "approval_decided", approval: first },
    { type: "approval_decided", approval: second },
    { type: "question_answered", question },
    { type: "thread_cancelled", thread: "elsewhere", messageIds: ["m3"] },
    { type: "question_answered", question: other },
  ]);
});

it("publishes no thread_cancelled when no message stopped", () => {
  const s = setup();
  const approval = anApproval();
  s.announce.execute(
    new AnnounceEndedThreadsCommand([
      { thread: "chat", ids: [], approvals: [approval], questions: [] },
    ]),
  );
  expect(s.events.emitted).toEqual([{ type: "approval_decided", approval }]);
});
