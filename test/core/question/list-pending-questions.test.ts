import { expect, it } from "vitest";
import { ListPendingQuestionsQuery } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.query.ts";
import { ListPendingQuestionsUseCase } from "../../../src/core/question/queries/list-pending-questions/list-pending-questions.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";

function setup() {
  const questions = new InMemoryQuestionRepository();
  return { questions, list: new ListPendingQuestionsUseCase(questions) };
}

it("lists the pending questions of every thread", () => {
  const s = setup();
  s.questions.insert(aQuestion({ id: "mine" }));
  s.questions.insert(aQuestion({ id: "other", thread: "elsewhere" }));
  s.questions.insert(aQuestion({ id: "done", status: "answered" }));
  const out = s.list.execute(new ListPendingQuestionsQuery());
  expect(out.map((q) => q.id)).toEqual(["mine", "other"]);
});

it("returns an empty list when nothing is pending", () => {
  const s = setup();
  expect(s.list.execute(new ListPendingQuestionsQuery())).toEqual([]);
});
