import { expect, it } from "vitest";
import { AskQuestionsCommand } from "../../../src/core/question/commands/ask-questions/ask-questions.command.ts";
import { AskQuestionsUseCase } from "../../../src/core/question/commands/ask-questions/ask-questions.use-case.ts";
import type { NewQuestion } from "../../../src/core/question/domain/model/question.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";

const AT = "2030-01-01T00:00:00.000Z";

const fields = (id: string): NewQuestion => ({
  id,
  agent: "worker",
  thread: "chat",
  messageId: "m1",
  question: `which ${id}?`,
  options: ["a"],
  multiple: false,
});

it("stores the questions as pending at the clock's time and returns them in order", () => {
  const questions = new InMemoryQuestionRepository();
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  const ask = new AskQuestionsUseCase(questions, clock);
  const out = ask.execute(new AskQuestionsCommand([fields("z"), fields("b")]));
  const expected = [fields("z"), fields("b")].map((q) => ({
    ...q,
    status: "pending",
    createdAt: AT,
  }));
  expect(out).toEqual(expected);
  expect(questions.items).toEqual(expected);
});
