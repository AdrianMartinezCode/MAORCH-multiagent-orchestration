import { describe, expect, it } from "vitest";
import { InvalidAnswerError } from "../../../src/core/question/domain/errors/invalid-answer.error.ts";
import {
  type NewQuestion,
  Question,
} from "../../../src/core/question/domain/model/question.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { refusal } from "../fakes/refusal.ts";

const AT = "2030-01-01T00:00:00.000Z";
const LATER = "2030-01-02T00:00:00.000Z";

const proposed = () =>
  aQuestion({
    proposal: { choices: ["a"], answer: "a", by: "external:term", at: AT },
  });

const answered = () =>
  aQuestion({
    status: "answered",
    answer: "a",
    answeredBy: "human",
    answeredAt: AT,
  });

it("creates a pending question from the new fields, at the passed time", () => {
  const fields: NewQuestion = {
    id: "q9",
    agent: "researcher",
    thread: "t",
    messageId: "m9",
    question: "which X?",
    options: ["a", "b"],
    multiple: true,
  };
  expect(Question.create(fields, AT)).toEqual({
    ...fields,
    status: "pending",
    createdAt: AT,
  });
});

describe("answer", () => {
  it.each(["human", "relayed"] as const)("answers by %s", (by) => {
    const q = aQuestion();
    expect(Question.answer(q, "yes", by, LATER)).toEqual({
      ...q,
      status: "answered",
      answer: "yes",
      answeredBy: by,
      answeredAt: LATER,
    });
    expect(q).toEqual(aQuestion());
  });

  it("keeps the proposal", () => {
    const out = Question.answer(proposed(), "b", "human", LATER);
    expect(out?.proposal).toEqual(proposed().proposal);
  });

  it("returns null for an answered question, leaving it unchanged", () => {
    const q = answered();
    expect(Question.answer(q, "b", "relayed", LATER)).toBeNull();
    expect(q).toEqual(answered());
  });
});

describe("propose", () => {
  it("stores the proposal with its time, still pending", () => {
    const q = aQuestion();
    const p = { choices: ["a"], text: "why", answer: "a; why", by: "x" };
    expect(Question.propose(q, p, LATER)).toEqual({
      ...q,
      proposal: { ...p, at: LATER },
    });
    expect(q).toEqual(aQuestion());
  });

  it("replaces an earlier proposal entirely", () => {
    const q = proposed();
    const out = Question.propose(q, { answer: "new", by: "y" }, LATER);
    expect(out?.proposal).toStrictEqual({ answer: "new", by: "y", at: LATER });
    expect(q).toEqual(proposed());
  });

  it("returns null for an answered question, leaving it unchanged", () => {
    const q = answered();
    expect(Question.propose(q, { answer: "b", by: "x" }, LATER)).toBeNull();
    expect(q).toEqual(answered());
  });
});

describe("answerText", () => {
  const q = aQuestion({ options: ["a", "b"] });
  const many = aQuestion({ options: ["a", "b"], multiple: true });

  it("joins the choices, then the trimmed text", () => {
    expect(
      Question.answerText(many, { choices: ["a", "b"], text: " why " }),
    ).toBe("a, b — why");
    expect(Question.answerText(q, { choices: ["a"] })).toBe("a");
    expect(Question.answerText(q, { text: " free " })).toBe("free");
  });

  it.each([
    [{ choices: ["z"] }, "'z' is not an option of question q1"],
    [{ choices: ["a", "b"] }, "question q1 takes one option"],
    [{ text: "  " }, "an answer needs a choice or some text"],
  ])("refuses %o", (answer, message) => {
    expect(refusal(() => Question.answerText(q, answer))).toEqual([
      InvalidAnswerError,
      message,
    ]);
  });
});

it("reads the CLI's text as a chosen option when exact, else as free text", () => {
  const q = aQuestion({ options: ["a", "b"] });
  expect(Question.fromText(q, " a ")).toEqual({ choices: ["a"] });
  expect(Question.fromText(q, "a, please")).toEqual({ text: "a, please" });
});

describe("dismiss", () => {
  it("closes the question as cancelled, with no answer", () => {
    const q = aQuestion();
    const out = Question.dismiss(q, LATER);
    expect(out).toEqual({
      ...q,
      status: "answered",
      answeredBy: "cancel",
      answeredAt: LATER,
    });
    expect(out).not.toHaveProperty("answer");
    expect(q).toEqual(aQuestion());
  });

  it("keeps the proposal", () => {
    const out = Question.dismiss(proposed(), LATER);
    expect(out?.proposal).toEqual(proposed().proposal);
  });

  it("returns null for an answered question, leaving it unchanged", () => {
    const q = answered();
    expect(Question.dismiss(q, LATER)).toBeNull();
    expect(q).toEqual(answered());
  });
});
