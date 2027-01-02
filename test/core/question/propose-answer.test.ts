import { expect, it } from "vitest";
import { ProposeAnswerCommand } from "../../../src/core/question/commands/propose-answer/propose-answer.command.ts";
import { ProposeAnswerUseCase } from "../../../src/core/question/commands/propose-answer/propose-answer.use-case.ts";
import { InvalidAnswerError } from "../../../src/core/question/domain/errors/invalid-answer.error.ts";
import { PendingQuestionNotFoundError } from "../../../src/core/question/domain/errors/pending-question-not-found.error.ts";
import { QuestionAlreadyAnsweredError } from "../../../src/core/question/domain/errors/question-already-answered.error.ts";
import type {
  Question,
  QuestionAnswer,
} from "../../../src/core/question/domain/model/question.ts";
import type { QuestionRepository } from "../../../src/core/question/ports/out/question.repository.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import { TaskNotFoundError } from "../../../src/core/task/domain/errors/task-not-found.error.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { CheckThreadEndedPort } from "../../../src/core/task/ports/in/check-thread-ended.port.ts";
import type { GetTaskPort } from "../../../src/core/task/ports/in/get-task.port.ts";
import { CheckThreadVisibleUseCase } from "../../../src/core/task/queries/check-thread-visible/check-thread-visible.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { aTask } from "../fakes/a-task.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { refusal } from "../fakes/refusal.ts";

const AT = "2030-01-01T00:00:00.000Z";
const CALLER = "external:term";

function setup(
  over: Partial<Question> = {},
  opts: { ended?: string; getTaskError?: Error } = {},
) {
  const repo = new InMemoryQuestionRepository();
  repo.add(
    aQuestion({
      thread: Task.threadOf("t_1"),
      options: ["a", "b"],
      ...over,
    }),
  );
  const log: string[] = [];
  let inside = false;
  const note = (what: string) => log.push(inside ? `in:${what}` : what);
  const unitOfWork: UnitOfWork = {
    run<T>(work: () => T): T {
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
  const checkThreadEnded: CheckThreadEndedPort = {
    execute: () => opts.ended ?? null,
  };
  const asked: [string, string][] = [];
  const getTask: GetTaskPort = {
    execute: ({ caller, id }) => {
      asked.push([caller, id]);
      if (opts.getTaskError) throw opts.getTaskError;
      return { task: aTask({ id }), events: [] };
    },
  };
  const events = new RecordingEvents((body) => note(body.type));
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  const useCase = new ProposeAnswerUseCase(
    unitOfWork,
    questions,
    new CheckThreadVisibleUseCase(checkThreadEnded, getTask),
    clock,
    events,
  );
  const propose = (answer: QuestionAnswer = { choices: ["a"] }, id = "q1") =>
    useCase.execute(new ProposeAnswerCommand(CALLER, id, answer));
  return { repo, log, asked, events, propose };
}

it("stores the caller's proposal on a pending question of its task", () => {
  const s = setup();
  const out = s.propose({ choices: ["a"], text: " why " });
  expect(out.taskId).toBe("t_1");
  expect(out.question.status).toBe("pending");
  expect(out.question.proposal).toStrictEqual({
    choices: ["a"],
    text: "why",
    answer: "a — why",
    by: CALLER,
    at: AT,
  });
  expect(s.repo.get("q1")).toEqual(out.question);
  expect(s.asked).toEqual([[CALLER, "t_1"]]);
});

it("replaces an earlier proposal entirely", () => {
  const s = setup();
  s.propose({ choices: ["a"] });
  s.propose({ choices: [], text: "other" });
  expect(s.repo.get("q1")?.proposal).toStrictEqual({
    text: "other",
    answer: "other",
    by: CALLER,
    at: AT,
  });
});

it("reads and saves inside one unit of work, then emits question_proposed", () => {
  const s = setup();
  const { question } = s.propose();
  expect(s.log).toEqual(["in:get", "in:save", "commit", "question_proposed"]);
  expect(s.events.emitted).toEqual([{ type: "question_proposed", question }]);
});

const refused = [
  PendingQuestionNotFoundError,
  "no pending question q1 of yours",
] as const;

it.each([
  [
    "a question dismissed with its thread",
    setup.bind(null, { status: "answered", answeredBy: "cancel" }),
  ],
  [
    "an answered question outside the caller's trees",
    setup.bind(
      null,
      { status: "answered", answeredBy: "human", answeredAt: AT },
      { getTaskError: new TaskNotFoundError("t_1") },
    ),
  ],
  ["a thread of no task", setup.bind(null, { thread: "chat" })],
  ["an ended thread", setup.bind(null, {}, { ended: "cancelled" })],
  [
    "a task outside the caller's trees",
    setup.bind(null, {}, { getTaskError: new TaskNotFoundError("t_1") }),
  ],
])("refuses %s as not the caller's", (_name, make) => {
  const s = make();
  expect(refusal(() => s.propose())).toEqual(refused);
  expect(s.repo.get("q1")?.proposal).toBeUndefined();
  expect(s.events.emitted).toEqual([]);
});

it("says by whom and when an answered question of the caller's was answered", () => {
  const s = setup({ status: "answered", answeredBy: "human", answeredAt: AT });
  expect(refusal(() => s.propose())).toEqual([
    QuestionAlreadyAnsweredError,
    `question q1 was already answered by the human at ${AT}`,
  ]);
  expect(s.repo.get("q1")?.proposal).toBeUndefined();
  expect(s.events.emitted).toEqual([]);
});

it("refuses an unknown question as not the caller's", () => {
  expect(refusal(() => setup().propose({ text: "x" }, "nope"))).toEqual([
    PendingQuestionNotFoundError,
    "no pending question nope of yours",
  ]);
});

it("passes on an error of getTask that is not a domain error", () => {
  const s = setup({}, { getTaskError: new TypeError("boom") });
  expect(refusal(() => s.propose())).toEqual([TypeError, "boom"]);
});

it("refuses an answer that does not fit", () => {
  const s = setup();
  expect(refusal(() => s.propose({ choices: ["z"] }))).toEqual([
    InvalidAnswerError,
    "'z' is not an option of question q1",
  ]);
  expect(s.repo.get("q1")?.proposal).toBeUndefined();
});
