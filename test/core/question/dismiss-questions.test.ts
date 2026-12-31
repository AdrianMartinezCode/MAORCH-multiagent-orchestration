import { expect, it } from "vitest";
import { DismissQuestionsCommand } from "../../../src/core/question/commands/dismiss-questions/dismiss-questions.command.ts";
import { DismissQuestionsUseCase } from "../../../src/core/question/commands/dismiss-questions/dismiss-questions.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";

const AT = "2030-01-01T00:00:00.000Z";
const OLD = "2026-01-01T00:00:00.000Z";
const NEW = "2026-01-02T00:00:00.000Z";

function setup() {
  const questions = new InMemoryQuestionRepository();
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  return {
    questions,
    dismiss: new DismissQuestionsUseCase(questions, clock),
  };
}

const dismissed = {
  status: "answered",
  answeredBy: "cancel",
  answeredAt: AT,
} as const;

it("dismisses the thread's pending questions at the clock's time, oldest first, and stores them", () => {
  const s = setup();
  const newer = aQuestion({ id: "newer", createdAt: NEW });
  const older = aQuestion({ id: "older", createdAt: OLD });
  s.questions.insert(newer);
  s.questions.insert(older);
  const out = s.dismiss.execute(new DismissQuestionsCommand("chat"));
  expect(out).toEqual([
    { ...older, ...dismissed },
    { ...newer, ...dismissed },
  ]);
  expect(s.questions.get("older")).toEqual({ ...older, ...dismissed });
  expect(s.questions.get("newer")).toEqual({ ...newer, ...dismissed });
});

it("leaves other threads and already answered questions untouched", () => {
  const s = setup();
  const other = aQuestion({ id: "other", thread: "elsewhere" });
  const done = aQuestion({
    id: "done",
    status: "answered",
    answer: "a",
    answeredBy: "human",
    answeredAt: OLD,
  });
  s.questions.insert(other);
  s.questions.insert(done);
  s.questions.insert(aQuestion({ id: "mine" }));
  const out = s.dismiss.execute(new DismissQuestionsCommand("chat"));
  expect(out.map((q) => q.id)).toEqual(["mine"]);
  expect(s.questions.get("other")).toEqual(other);
  expect(s.questions.get("done")).toEqual(done);
});

it("returns an empty list when the thread has nothing pending", () => {
  const s = setup();
  expect(s.dismiss.execute(new DismissQuestionsCommand("chat"))).toEqual([]);
});
