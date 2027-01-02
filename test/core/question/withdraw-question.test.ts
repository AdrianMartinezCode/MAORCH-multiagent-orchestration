import { expect, it } from "vitest";
import { WithdrawQuestionCommand } from "../../../src/core/question/commands/withdraw-question/withdraw-question.command.ts";
import { WithdrawQuestionUseCase } from "../../../src/core/question/commands/withdraw-question/withdraw-question.use-case.ts";
import type { Question } from "../../../src/core/question/domain/model/question.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";

const AT = "2030-01-01T00:00:00.000Z";

const aQuietQuestion = (over: Partial<Question> = {}): Question => {
  const { messageId: _, ...base } = aQuestion(over);
  return { ...base, quiet: true };
};

function setup(question: Question) {
  const repo = new InMemoryQuestionRepository();
  repo.add(question);
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  const withdraw = new WithdrawQuestionUseCase(repo, clock);
  const take = (id = "q1") =>
    withdraw.execute(new WithdrawQuestionCommand(id));
  return { repo, take };
}

it("withdraws a pending quiet question as dismissed", () => {
  const s = setup(aQuietQuestion());
  const out = s.take();
  expect(out).toMatchObject({
    status: "answered",
    answeredBy: "cancel",
    answeredAt: AT,
  });
  expect(s.repo.get("q1")).toEqual(out);
});

it("withdraws nothing when the question is not pending", () => {
  const s = setup(aQuietQuestion({ status: "answered", answer: "a" }));
  const before = s.repo.get("q1");
  expect(s.take()).toBeNull();
  expect(s.take("nope")).toBeNull();
  expect(s.repo.get("q1")).toEqual(before);
});

it("does not withdraw a question that is not quiet", () => {
  const s = setup(aQuestion());
  expect(s.take()).toBeNull();
  expect(s.repo.get("q1")?.status).toBe("pending");
});
