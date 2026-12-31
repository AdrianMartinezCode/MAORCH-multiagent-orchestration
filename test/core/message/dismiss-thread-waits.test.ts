import { expect, it } from "vitest";
import { DismissThreadWaitsCommand } from "../../../src/core/message/commands/dismiss-thread-waits/dismiss-thread-waits.command.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";
import { waitsSetup } from "./setup.ts";

const command = new DismissThreadWaitsCommand("chat", "stop");

it("dismisses the thread's pending and approved approvals and its pending questions", () => {
  const s = waitsSetup();
  s.approvals.add(anApproval({ id: "asked" }));
  s.approvals.add(anApproval({ id: "granted", status: "approved" }));
  s.questions.insert(aQuestion({ id: "open" }));
  const out = s.dismissWaits.execute(command);
  expect(out.approvals.map((a) => [a.id, a.status, a.reason])).toEqual([
    ["asked", "rejected", "dismissed: stop"],
    ["granted", "rejected", "dismissed after approval: stop"],
  ]);
  expect(out.questions.map((q) => [q.id, q.answeredBy])).toEqual([
    ["open", "cancel"],
  ]);
  expect(s.approvals.open()).toEqual([]);
  expect(s.questions.pending()).toEqual([]);
});

it("leaves other threads and closed waits untouched", () => {
  const s = waitsSetup();
  const other = anApproval({ id: "other", thread: "elsewhere" });
  const used = anApproval({ id: "used", status: "used" });
  const elsewhere = aQuestion({ id: "elsewhere", thread: "elsewhere" });
  const done = aQuestion({ id: "done", status: "answered", answer: "a" });
  s.approvals.add(other);
  s.approvals.add(used);
  s.questions.insert(elsewhere);
  s.questions.insert(done);
  expect(s.dismissWaits.execute(command)).toEqual({
    approvals: [],
    questions: [],
  });
  expect(s.approvals.get("other")?.status).toBe("pending");
  expect(s.approvals.get("used")?.status).toBe("used");
  expect(s.questions.get("elsewhere")?.status).toBe("pending");
  expect(s.questions.get("done")?.answer).toBe("a");
});
