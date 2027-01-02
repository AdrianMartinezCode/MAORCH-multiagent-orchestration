import { describe, expect, it } from "vitest";
import { InvalidQuestionError } from "../../../src/core/question/domain/errors/invalid-question.error.ts";
import {
  MAX_OPTIONS,
  type NewQuestion,
  Question,
} from "../../../src/core/question/domain/model/question.ts";

const fields: NewQuestion = {
  id: "q1",
  agent: "worker",
  thread: "chat",
  messageId: "m1",
  question: "which?",
  options: [],
  multiple: false,
};

const create = (over: Partial<NewQuestion>) => () =>
  Question.create({ ...fields, ...over }, "2026-01-01T00:00:00.000Z");

const options = (count: number) =>
  Array.from({ length: count }, (_, i) => `option ${i}`);

describe("Question.create", () => {
  it("refuses an empty or blank question as invalid", () => {
    expect(create({ question: "" })).toThrow(InvalidQuestionError);
    expect(create({ question: "  \n " })).toThrow(InvalidQuestionError);
    expect(create({ question: "" })).toThrow(
      expect.objectContaining({ kind: "invalid" }),
    );
  });

  it("refuses more than MAX_OPTIONS options", () => {
    expect(create({ options: options(MAX_OPTIONS + 1) })).toThrow(
      InvalidQuestionError,
    );
  });

  it("refuses two options equal after trim", () => {
    expect(create({ options: ["yes", " yes "] })).toThrow(InvalidQuestionError);
  });

  it("takes exactly MAX_OPTIONS different options", () => {
    expect(create({ options: options(MAX_OPTIONS) })).not.toThrow();
  });

  it("takes a multiple question with fewer than two options", () => {
    expect(create({ multiple: true })).not.toThrow();
    expect(create({ multiple: true, options: ["yes"] })).not.toThrow();
  });
});
