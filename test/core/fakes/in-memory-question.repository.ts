import type { Question } from "../../../src/core/question/domain/model/question.ts";
import type { QuestionRepository } from "../../../src/core/question/ports/out/question.repository.ts";

/** A copy as SQLite reads the row back. */
const asRead = (question: Question): Question => {
  const { answeredBy, ...rest } = structuredClone(question);
  return rest.status === "answered"
    ? { ...rest, answeredBy: answeredBy ?? "human" }
    : rest;
};

/** Behaves as `SqliteQuestionRepository`: see test/question-repository.contract.test.ts. */
export class InMemoryQuestionRepository implements QuestionRepository {
  /** In insertion order; a test may push here to arrange. */
  readonly items: Question[] = [];

  add(question: Question): void {
    if (this.get(question.id)) {
      throw new Error(`question ${question.id} exists`);
    }
    this.items.push(structuredClone(question));
  }

  get(id: string): Question | null {
    const question = this.items.find((q) => q.id === id);
    return question ? asRead(question) : null;
  }

  save(question: Question): void {
    const index = this.items.findIndex((q) => q.id === question.id);
    if (index >= 0) this.items[index] = structuredClone(question);
  }

  pending(): Question[] {
    return this.items
      .filter((q) => q.status === "pending")
      .map(asRead)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  pendingOfThread(thread: string): Question[] {
    return this.pending().filter((q) => q.thread === thread);
  }
}
