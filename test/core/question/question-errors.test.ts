import { describe, expect, it } from "vitest";
import { PendingQuestionNotFoundError } from "../../../src/core/question/domain/errors/pending-question-not-found.error.ts";
import { ProposalChangedError } from "../../../src/core/question/domain/errors/proposal-changed.error.ts";
import { QuestionAlreadyAnsweredError } from "../../../src/core/question/domain/errors/question-already-answered.error.ts";
import { QuestionAnsweredError } from "../../../src/core/question/domain/errors/question-answered.error.ts";
import { QuestionNotFoundError } from "../../../src/core/question/domain/errors/question-not-found.error.ts";
import { QuestionNotProposedError } from "../../../src/core/question/domain/errors/question-not-proposed.error.ts";
import { QuestionTaskEndedError } from "../../../src/core/question/domain/errors/question-task-ended.error.ts";
import type {
  DomainError,
  ErrorKind,
} from "../../../src/core/shared/domain.error.ts";
import { aQuestion } from "../fakes/a-question.ts";

const cases: [string, () => DomainError, ErrorKind, string][] = [
  [
    "QuestionAlreadyAnsweredError",
    () =>
      new QuestionAlreadyAnsweredError(
        aQuestion({
          status: "answered",
          answeredBy: "relayed",
          answeredAt: "2030-01-01",
          proposal: { answer: "a", by: "external:term", at: "2030-01-01" },
        }),
      ),
    "conflict",
    "question q1 was already answered by external:term (trusted relay) at 2030-01-01",
  ],
  [
    "QuestionAnsweredError",
    () => new QuestionAnsweredError("q1"),
    "conflict",
    "question q1 is already answered",
  ],
  [
    "QuestionTaskEndedError",
    () => new QuestionTaskEndedError("q1", "task failed"),
    "conflict",
    "question q1 belongs to an ended task (task failed); dismissed",
  ],
  [
    "QuestionNotProposedError",
    () => new QuestionNotProposedError("q1"),
    "conflict",
    "question q1 has no proposal",
  ],
  [
    "ProposalChangedError",
    () => new ProposalChangedError("q1"),
    "conflict",
    "the proposal on question q1 changed; look at it again",
  ],
  [
    "QuestionNotFoundError",
    () => new QuestionNotFoundError("q1"),
    "not_found",
    "no question q1",
  ],
  [
    "PendingQuestionNotFoundError",
    () => new PendingQuestionNotFoundError("q1"),
    "not_found",
    "no pending question q1 of yours",
  ],
];

describe("question errors", () => {
  it.each(cases)("%s has its own kind and text", (_, make, kind, message) => {
    const error = make();

    expect([error.kind, error.message]).toEqual([kind, message]);
  });
});
