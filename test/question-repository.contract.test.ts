// The behaviour every `QuestionRepository` has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { Question } from "../src/core/question/domain/model/question.ts";
import type { QuestionRepository } from "../src/core/question/ports/out/question.repository.ts";
import { aQuestion } from "./core/fakes/a-question.ts";
import { InMemoryQuestionRepository } from "./core/fakes/in-memory-question.repository.ts";

type Opened = { questions: QuestionRepository; close: () => void };

const implementations: [string, () => Opened][] = [
  [
    "InMemoryQuestionRepository",
    () => ({ questions: new InMemoryQuestionRepository(), close: () => {} }),
  ],
  [
    "SqliteQuestionRepository",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "questions-contract-"));
      const store = new SqliteDatabase(join(dir, "agents.db"));
      return {
        questions: store.questions,
        close: () => {
          store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
];

const ids = (list: Question[]) => list.map((q) => q.id);

const T0 = "2030-01-01T00:00:00.000Z";
const T1 = "2030-01-02T00:00:00.000Z";
const T2 = "2030-01-03T00:00:00.000Z";

/** Every field a caller could reach into; a new object each call. */
const full = (over: Partial<Question> = {}) =>
  aQuestion({
    options: ["a", "b"],
    multiple: true,
    proposal: {
      choices: ["a"],
      text: "why",
      answer: "a; why",
      by: "external:term",
      at: T0,
    },
    ...over,
  });

const scramble = (q: Question) => {
  Object.assign(q.options, ["changed"]);
  if (q.proposal?.choices) Object.assign(q.proposal.choices, ["changed"]);
  if (q.proposal) Object.assign(q.proposal, { answer: "changed" });
  Object.assign(q, { question: "changed", thread: "changed" });
};

const found = (q: Question | null | undefined): Question => {
  if (!q) throw new Error("no question");
  return q;
};

const handles: [string, (questions: QuestionRepository) => void][] = [
  [
    "passed to add",
    (questions) => {
      const q = full();
      questions.add(q);
      scramble(q);
    },
  ],
  [
    "passed to save",
    (questions) => {
      questions.add(aQuestion());
      const q = full();
      questions.save(q);
      scramble(q);
    },
  ],
  [
    "got from get",
    (questions) => {
      questions.add(full());
      scramble(found(questions.get("q1")));
    },
  ],
  [
    "got from pending",
    (questions) => {
      questions.add(full());
      scramble(found(questions.pending()[0]));
    },
  ],
  [
    "got from pendingOfThread",
    (questions) => {
      questions.add(full());
      scramble(found(questions.pendingOfThread("chat")[0]));
    },
  ],
];

describe.each(implementations)(
  "QuestionRepository contract: %s",
  (_name, open) => {
    let questions: QuestionRepository;
    let close: () => void;

    beforeEach(() => {
      ({ questions, close } = open());
    });

    afterEach(() => {
      close();
    });

    describe("add and get", () => {
      it("gives back an equal pending question", () => {
        const q = aQuestion({ options: ["a", "b"], multiple: true });
        questions.add(q);
        expect(questions.get("q1")).toEqual(q);
      });

      it("gives back an equal answered question with its proposal", () => {
        const q = full({
          status: "answered",
          answer: "b",
          answeredAt: T1,
          answeredBy: "relayed",
        });
        questions.add(q);
        expect(questions.get("q1")).toEqual(q);
      });

      it("reads an answered question without answeredBy as answered by the human", () => {
        const q = aQuestion({
          status: "answered",
          answer: "b",
          answeredAt: T1,
        });
        questions.add(q);
        expect(questions.get("q1")).toEqual({ ...q, answeredBy: "human" });
      });

      it("throws on a taken id and keeps the first", () => {
        questions.add(aQuestion());
        expect(() =>
          questions.add(aQuestion({ question: "other?" })),
        ).toThrow();
        expect(questions.get("q1")).toEqual(aQuestion());
      });

      it("returns null for an unknown id", () => {
        expect(questions.get("q_missing")).toBeNull();
      });
    });

    describe("save", () => {
      it("replaces the stored question with an answered one", () => {
        const q = aQuestion();
        questions.add(q);
        const next = found(Question.answer(q, "yes", "human", T1));
        questions.save(next);
        expect(questions.get("q1")).toEqual(next);
      });

      it("replaces the stored question with a dismissed one", () => {
        const q = full();
        questions.add(q);
        const next = found(Question.dismiss(q, T1));
        questions.save(next);
        expect(questions.get("q1")).toEqual(next);
      });

      it("replaces a proposal with a later one, and keeps it after the answer", () => {
        const q = full();
        questions.add(q);
        const second = found(
          Question.propose(q, { answer: "b", by: "other" }, T1),
        );
        questions.save(second);
        expect(questions.get("q1")).toEqual(second);
        const done = found(Question.answer(second, "b", "human", T2));
        questions.save(done);
        expect(questions.get("q1")).toEqual(done);
      });

      it("adds nothing for an unknown id", () => {
        questions.save(aQuestion());
        expect(questions.get("q1")).toBeNull();
        expect(questions.pending()).toEqual([]);
      });

      it("does not change the list order", () => {
        questions.add(aQuestion({ id: "b" }));
        questions.add(aQuestion({ id: "a" }));
        questions.save(aQuestion({ id: "b", question: "again?" }));
        expect(ids(questions.pending())).toEqual(["b", "a"]);
        expect(ids(questions.pendingOfThread("chat"))).toEqual(["b", "a"]);
      });
    });

    describe("lists", () => {
      const seed = () => {
        questions.add(aQuestion({ id: "d", createdAt: T1 }));
        questions.add(aQuestion({ id: "c", createdAt: T0 }));
        questions.add(aQuestion({ id: "a", createdAt: T1 }));
        questions.add(aQuestion({ id: "x", createdAt: T0, thread: "other" }));
        questions.add(
          aQuestion({
            id: "done",
            status: "answered",
            answer: "a",
            answeredBy: "human",
            answeredAt: T2,
          }),
        );
      };

      it("lists pending questions oldest first, ties by insertion", () => {
        seed();
        expect(ids(questions.pending())).toEqual(["c", "x", "d", "a"]);
      });

      it("lists one thread's pending questions oldest first, ties by insertion", () => {
        seed();
        expect(ids(questions.pendingOfThread("chat"))).toEqual(["c", "d", "a"]);
      });
    });

    it.each(handles)(
      "keeps the stored question when the caller changes what it %s",
      (_handle, change) => {
        change(questions);
        expect(questions.get("q1")).toEqual(full());
      },
    );
  },
);
