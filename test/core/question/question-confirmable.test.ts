import { describe, expect, it } from "vitest";
import { Question } from "../../../src/core/question/domain/model/question.ts";
import { DomainError } from "../../../src/core/shared/domain.error.ts";
import { aQuestion } from "../fakes/a-question.ts";

const at = "2026-01-02T00:00:00.000Z";
const proposal = { text: "yes", answer: "yes", by: "external:x", at };

/** The kind and message of the domain error `run` throws, or null. */
function refused(run: () => unknown): [string, string] | null {
  try {
    run();
  } catch (e) {
    if (e instanceof DomainError) return [e.kind, e.message];
    throw e;
  }
  return null;
}

const answered: [string, string] = [
  "conflict",
  "question q1 is already answered",
];

describe("Question.checkPending", () => {
  it("lets a pending question through", () => {
    expect(refused(() => Question.checkPending(aQuestion()))).toBeNull();
  });

  it("refuses an answered question", () => {
    const q = aQuestion({ status: "answered" });

    expect(refused(() => Question.checkPending(q))).toEqual(answered);
  });
});

describe("Question.confirmable", () => {
  it("returns the proposal made at that time", () => {
    const q = aQuestion({ proposal });

    expect(Question.confirmable(q, at)).toEqual(proposal);
  });

  it("refuses an answered question before looking at its proposal", () => {
    const q = aQuestion({ status: "answered" });

    expect(refused(() => Question.confirmable(q, at))).toEqual(answered);
  });

  it("refuses a question with no proposal", () => {
    expect(refused(() => Question.confirmable(aQuestion(), at))).toEqual([
      "conflict",
      "question q1 has no proposal",
    ]);
  });

  it("refuses a proposal that changed", () => {
    const q = aQuestion({ proposal });

    expect(
      refused(() => Question.confirmable(q, "2026-01-01T00:00:00.000Z")),
    ).toEqual([
      "conflict",
      "the proposal on question q1 changed; look at it again",
    ]);
  });
});
