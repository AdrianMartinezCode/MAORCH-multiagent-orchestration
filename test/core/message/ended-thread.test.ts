import { expect, it } from "vitest";
import { EndedThread } from "../../../src/core/message/domain/model/ended-thread.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { anApproval } from "../fakes/an-approval.ts";

const nothing: EndedThread = {
  thread: "chat",
  ids: [],
  approvals: [],
  questions: [],
};

it("is unchanged when nothing stopped and nothing was dismissed", () => {
  expect(EndedThread.changed(nothing)).toBe(false);
});

it.each<[string, Partial<EndedThread>]>([
  ["a stopped message", { ids: ["m1"] }],
  ["a dismissed approval", { approvals: [anApproval()] }],
  ["a dismissed question", { questions: [aQuestion()] }],
])("is changed by %s", (_name, over) => {
  expect(EndedThread.changed({ ...nothing, ...over })).toBe(true);
});
