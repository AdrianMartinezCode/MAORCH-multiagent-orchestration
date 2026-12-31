import type {
  Question,
  QuestionStore,
} from "../../../src/ports/store/question.ts";

/** The use cases call `pending` and `dismissThread`; the rest throws. */
export class FakeQuestionStore implements QuestionStore {
  readonly items: Question[] = [];

  pending(): Question[] {
    return this.items.filter((q) => q.status === "pending");
  }

  dismissThread(thread: string): Question[] {
    const hit = this.pending().filter((q) => q.thread === thread);
    for (const q of hit) {
      Object.assign(q, { status: "answered", answeredBy: "cancel" });
    }
    return hit;
  }

  add(): never {
    throw new Error("not faked: add");
  }
  get(): never {
    throw new Error("not faked: get");
  }
  answer(): never {
    throw new Error("not faked: answer");
  }
  propose(): never {
    throw new Error("not faked: propose");
  }
}
