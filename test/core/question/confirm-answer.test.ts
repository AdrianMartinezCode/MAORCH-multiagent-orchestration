import { expect, it } from "vitest";
import { AnswerQuestionCommand } from "../../../src/core/question/commands/answer-question/answer-question.command.ts";
import { ConfirmAnswerCommand } from "../../../src/core/question/commands/confirm-answer/confirm-answer.command.ts";
import { ConfirmAnswerUseCase } from "../../../src/core/question/commands/confirm-answer/confirm-answer.use-case.ts";
import { ProposalChangedError } from "../../../src/core/question/domain/errors/proposal-changed.error.ts";
import { QuestionAnsweredError } from "../../../src/core/question/domain/errors/question-answered.error.ts";
import { QuestionNotFoundError } from "../../../src/core/question/domain/errors/question-not-found.error.ts";
import { QuestionNotProposedError } from "../../../src/core/question/domain/errors/question-not-proposed.error.ts";
import type { Question } from "../../../src/core/question/domain/model/question.ts";
import type { AnswerQuestionPort } from "../../../src/core/question/ports/in/answer-question.port.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { refusal } from "../fakes/refusal.ts";

const AT = "2030-01-01T00:00:00.000Z";

const proposal = {
  choices: ["a"],
  text: "why",
  answer: "a — why",
  by: "external:term",
  at: AT,
};

function setup(over: Partial<Question> = { proposal }) {
  const questions = new InMemoryQuestionRepository();
  questions.add(aQuestion(over));
  const answered: AnswerQuestionCommand[] = [];
  const result = aQuestion({ status: "answered", answer: "a — why" });
  const answerQuestion: AnswerQuestionPort = {
    execute: (command) => {
      answered.push(command);
      return { question: result, message: aMessage() };
    },
  };
  const useCase = new ConfirmAnswerUseCase(questions, answerQuestion);
  return { answered, result, useCase };
}

it.each(["confirmed", "trusted"] as const)(
  "answers with the proposal's choices and text, %s",
  (how) => {
    const s = setup();
    const out = s.useCase.execute(new ConfirmAnswerCommand("q1", AT, how));
    expect(out).toEqual({ question: s.result });
    expect(s.answered).toEqual([
      new AnswerQuestionCommand(
        "q1",
        { choices: ["a"], text: "why" },
        { by: "external:term", how },
      ),
    ]);
  },
);

it.each([
  [
    "an unknown question",
    "nope",
    {},
    QuestionNotFoundError,
    "no question nope",
  ],
  [
    "an answered question",
    "q1",
    { proposal, status: "answered" as const },
    QuestionAnsweredError,
    "question q1 is already answered",
  ],
  [
    "a question with no proposal",
    "q1",
    {},
    QuestionNotProposedError,
    "question q1 has no proposal",
  ],
  [
    "a proposal made since the human looked",
    "q1",
    { proposal: { ...proposal, at: "2030-01-02T00:00:00.000Z" } },
    ProposalChangedError,
    "the proposal on question q1 changed; look at it again",
  ],
])("refuses %s", (_name, id, over, error, message) => {
  const s = setup(over);
  expect(
    refusal(() => s.useCase.execute(new ConfirmAnswerCommand(id, AT))),
  ).toEqual([error, message]);
  expect(s.answered).toEqual([]);
});
