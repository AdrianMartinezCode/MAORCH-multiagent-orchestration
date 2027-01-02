import { expect, it } from "vitest";
import { FindQuestionQuery } from "../../../src/core/question/queries/find-question/find-question.query.ts";
import { FindQuestionUseCase } from "../../../src/core/question/queries/find-question/find-question.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";

it("finds a question by id, or null", () => {
  const repo = new InMemoryQuestionRepository();
  repo.add(aQuestion());
  const find = new FindQuestionUseCase(repo);
  expect(find.execute(new FindQuestionQuery("q1"))).toEqual(repo.get("q1"));
  expect(find.execute(new FindQuestionQuery("nope"))).toBeNull();
});
