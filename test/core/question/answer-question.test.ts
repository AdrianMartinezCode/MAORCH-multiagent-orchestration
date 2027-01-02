import { expect, it } from "vitest";
import type { AnnounceEndedThreadsCommand } from "../../../src/core/message/commands/announce-ended-threads/announce-ended-threads.command.ts";
import type { AnnounceEndedThreadsPort } from "../../../src/core/message/ports/in/announce-ended-threads.port.ts";
import type { DismissStaleWaitsPort } from "../../../src/core/message/ports/in/dismiss-stale-waits.port.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";
import { FindMessageUseCase } from "../../../src/core/message/queries/find-message/find-message.use-case.ts";
import {
  AnswerQuestionCommand,
  type AnswerRelay,
} from "../../../src/core/question/commands/answer-question/answer-question.command.ts";
import { AnswerQuestionUseCase } from "../../../src/core/question/commands/answer-question/answer-question.use-case.ts";
import { InvalidAnswerError } from "../../../src/core/question/domain/errors/invalid-answer.error.ts";
import { QuestionAnsweredError } from "../../../src/core/question/domain/errors/question-answered.error.ts";
import { QuestionNotFoundError } from "../../../src/core/question/domain/errors/question-not-found.error.ts";
import { QuestionTaskEndedError } from "../../../src/core/question/domain/errors/question-task-ended.error.ts";
import type { Question } from "../../../src/core/question/domain/model/question.ts";
import type { QuestionRepository } from "../../../src/core/question/ports/out/question.repository.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { resolveQuestion } from "../../support/seed-question.ts";
import { aMessage } from "../fakes/a-message.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { refusal } from "../fakes/refusal.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const AT = "2030-01-01T00:00:00.000Z";

type Stale = ReturnType<DismissStaleWaitsPort["execute"]>;

function setup(
  over: Partial<Question> = {},
  opts: { stale?: Stale; before?: () => void } = {},
) {
  const repo = new InMemoryQuestionRepository();
  const queue = new InMemoryMessageQueue();
  repo.add(aQuestion({ messageId: "asked", options: ["a", "b"], ...over }));
  queue.messages.push(aMessage({ id: "asked", hops: 3 }));
  /** What happened, in order; `in:` marks what ran inside the unit of work. */
  const log: string[] = [];
  let inside = false;
  const note = (what: string) => log.push(inside ? `in:${what}` : what);
  const unitOfWork: UnitOfWork = {
    run<T>(work: () => T): T {
      opts.before?.();
      inside = true;
      try {
        const out = work();
        log.push("commit");
        return out;
      } finally {
        inside = false;
      }
    },
  };
  const questions: Pick<QuestionRepository, "get" | "save"> = {
    get: (id) => {
      note("get");
      return repo.get(id);
    },
    save: (q) => {
      note("save");
      repo.save(q);
    },
  };
  const messages: Pick<MessageQueue, "get" | "enqueue"> = {
    get: (id) => queue.get(id),
    enqueue: (message) => {
      note("enqueue");
      queue.enqueue(message);
    },
  };
  const dismissStale: DismissStaleWaitsPort = {
    execute: (command) => {
      note(`dismiss ${command.thread}`);
      return opts.stale ?? null;
    },
  };
  const announced: AnnounceEndedThreadsCommand[] = [];
  const announce: AnnounceEndedThreadsPort = {
    execute: (command) => {
      note("announce");
      announced.push(command);
    },
  };
  const events = new RecordingEvents((body) => note(body.type));
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  const useCase = new AnswerQuestionUseCase(
    unitOfWork,
    questions,
    new FindMessageUseCase(messages),
    sendMessageInto(queue, messages),
    dismissStale,
    announce,
    clock,
    events,
  );
  const answer = (
    a: AnswerQuestionCommand["answer"] = "a",
    relay?: AnswerRelay,
    id = "q1",
  ) => useCase.execute(new AnswerQuestionCommand(id, a, relay));
  return { repo, queue, log, events, announced, answer };
}

it("answers the question and sends the answer to the agent as the human's reply", () => {
  const s = setup();
  const out = s.answer({ choices: ["a"], text: "because" });
  expect(out.question).toMatchObject({
    status: "answered",
    answer: "a — because",
    answeredBy: "human",
    answeredAt: AT,
  });
  expect(s.repo.get("q1")).toEqual(out.question);
  expect(out.message).toMatchObject({
    thread: "chat",
    from: "human",
    to: "worker",
    kind: "reply",
    replyTo: "asked",
    cause: "asked",
    hops: 3,
    body: 'Answer to your question q1 ("which?"): a — because',
  });
  expect(s.queue.messages).toHaveLength(2);
});

it("uses 0 hops without a trigger message and quotes only a short first line", () => {
  const s = setup({
    messageId: "gone",
    question: `${"x".repeat(130)}\nmore`,
  });
  const { message } = s.answer();
  expect(message?.hops).toBe(0);
  expect(message?.body).toBe(
    `Answer to your question q1 ("${"x".repeat(117)}..."): a`,
  );
});

it.each([
  ["a", "a"],
  ["something else", "something else"],
])("takes the CLI's text %s as the answer", (text, answer) => {
  expect(setup().answer(text).question.answer).toBe(answer);
});

it.each([
  ["confirmed", "human", "confirmed by the human"],
  ["trusted", "relayed", "trusted by the human setting"],
] as const)("names the relay when %s", (how, answeredBy, note) => {
  const out = setup().answer("a", { by: "external:term", how });
  expect(out.question.answeredBy).toBe(answeredBy);
  expect(out.message?.body).toBe(
    `Answer to your question q1 ("which?"): a (relayed by external:term, ${note})`,
  );
});

it("reads, answers and saves inside one unit of work, then emits both events", () => {
  const s = setup();
  const { question, message } = s.answer();
  expect(s.log.filter((l) => l === "commit")).toHaveLength(1);
  expect(s.log).not.toContain("get");
  expect(s.log).toEqual(
    expect.arrayContaining(["in:get", "in:save", "in:enqueue"]),
  );
  expect(s.log.slice(-3)).toEqual([
    "commit",
    "question_answered",
    "message_queued",
  ]);
  expect(s.events.emitted).toEqual([
    { type: "question_answered", question },
    { type: "message_queued", message },
  ]);
});

it("refuses a question answered just before its unit of work began", () => {
  const s = setup({}, { before: () => resolveQuestion(s.repo, "q1", "b") });
  expect(refusal(() => s.answer())).toEqual([
    QuestionAnsweredError,
    "question q1 is already answered",
  ]);
  expect(s.repo.get("q1")?.answer).toBe("b");
  expect(s.queue.messages).toHaveLength(1);
  expect(s.events.emitted).toEqual([]);
});

it("refuses an unknown question", () => {
  expect(refusal(() => setup().answer("a", undefined, "nope"))).toEqual([
    QuestionNotFoundError,
    "no question nope",
  ]);
});

it("refuses an answer that does not fit, changing nothing", () => {
  const s = setup();
  expect(refusal(() => s.answer({ choices: ["z"] }))).toEqual([
    InvalidAnswerError,
    "'z' is not an option of question q1",
  ]);
  expect(s.repo.get("q1")?.status).toBe("pending");
  expect(s.queue.messages).toHaveLength(1);
});

it("commits an ended thread's dismissal, announces it, then refuses", () => {
  const stale = {
    thread: "chat",
    ids: [],
    approvals: [],
    questions: [],
    why: "cancelled",
  };
  const s = setup({}, { stale });
  expect(refusal(() => s.answer())).toEqual([
    QuestionTaskEndedError,
    "question q1 belongs to an ended task (cancelled); dismissed",
  ]);
  expect(s.log.filter((l) => l !== "in:get")).toEqual([
    "in:dismiss chat",
    "commit",
    "announce",
  ]);
  expect(s.announced.map((c) => c.ended)).toEqual([[stale]]);
  expect(s.queue.messages).toHaveLength(1);
});
