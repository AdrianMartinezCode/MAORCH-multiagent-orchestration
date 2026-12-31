import {
  type NewProposal,
  type NewQuestion,
  Question,
} from "../../../src/core/question/domain/model/question.ts";
import type { QuestionRepository } from "../../../src/core/question/ports/out/question.repository.ts";

const now = () => new Date().toISOString();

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

  insert(question: Question): void {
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
    return this.pendingInInsertionOrder().sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }

  pendingOfThread(thread: string): Question[] {
    return this.pending().filter((q) => q.thread === thread);
  }

  add(q: NewQuestion): Question {
    const question = Question.create(q, now());
    this.insert(question);
    return asRead(question);
  }

  answer(
    id: string,
    answer: string,
    by: "human" | "relayed" = "human",
  ): Question {
    return this.change(id, (q) => Question.answer(q, answer, by, now()));
  }

  propose(id: string, proposal: NewProposal): Question {
    return this.change(id, (q) => Question.propose(q, proposal, now()));
  }

  dismissThread(thread: string): Question[] {
    const at = now();
    return this.pendingInInsertionOrder()
      .filter((q) => q.thread === thread)
      .map((q) => this.change(q.id, (hit) => Question.dismiss(hit, at)));
  }

  private pendingInInsertionOrder(): Question[] {
    return this.items.filter((q) => q.status === "pending").map(asRead);
  }

  private change(
    id: string,
    rule: (question: Question) => Question | null,
  ): Question {
    const question = this.get(id);
    if (!question) throw new Error(`no question ${id}`);
    const changed = rule(question);
    if (!changed) throw new Error(`question ${id} is answered`);
    this.save(changed);
    return asRead(changed);
  }
}
