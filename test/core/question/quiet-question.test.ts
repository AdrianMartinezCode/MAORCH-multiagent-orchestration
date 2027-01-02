import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { FindMessageUseCase } from "../../../src/core/message/queries/find-message/find-message.use-case.ts";
import { AnswerQuestionCommand } from "../../../src/core/question/commands/answer-question/answer-question.command.ts";
import { AnswerQuestionUseCase } from "../../../src/core/question/commands/answer-question/answer-question.use-case.ts";
import { ConfirmAnswerCommand } from "../../../src/core/question/commands/confirm-answer/confirm-answer.command.ts";
import { ConfirmAnswerUseCase } from "../../../src/core/question/commands/confirm-answer/confirm-answer.use-case.ts";
import { RelayAnswerCommand } from "../../../src/core/question/commands/relay-answer/relay-answer.command.ts";
import { RelayAnswerUseCase } from "../../../src/core/question/commands/relay-answer/relay-answer.use-case.ts";
import { WithdrawQuestionCommand } from "../../../src/core/question/commands/withdraw-question/withdraw-question.command.ts";
import { WithdrawQuestionUseCase } from "../../../src/core/question/commands/withdraw-question/withdraw-question.use-case.ts";
import { Question } from "../../../src/core/question/domain/model/question.ts";
import { FindQuestionQuery } from "../../../src/core/question/queries/find-question/find-question.query.ts";
import { FindQuestionUseCase } from "../../../src/core/question/queries/find-question/find-question.use-case.ts";
import { aQuestion } from "../fakes/a-question.ts";
import { FakeClock } from "../fakes/fake-clock.ts";
import { ImmediateUnitOfWork } from "../fakes/immediate-unit-of-work.ts";
import { InMemoryMessageQueue } from "../fakes/in-memory-message.queue.ts";
import { InMemoryQuestionRepository } from "../fakes/in-memory-question.repository.ts";
import { RecordingEvents } from "../fakes/recording-events.ts";
import { sendMessageInto } from "../fakes/send-message-into.ts";

const AT = "2030-01-01T00:00:00.000Z";

const aQuietQuestion = (over: Partial<Question> = {}): Question => {
  const { messageId: _, ...base } = aQuestion(over);
  return { ...base, quiet: true };
};

const proposal = { text: "yes", answer: "yes", by: "external:term", at: AT };

function setup(question: Question = aQuietQuestion()) {
  const repo = new InMemoryQuestionRepository();
  const queue = new InMemoryMessageQueue();
  repo.add(question);
  const events = new RecordingEvents();
  const clock = new FakeClock();
  clock.time = Date.parse(AT);
  const answerQuestion = new AnswerQuestionUseCase(
    new ImmediateUnitOfWork(),
    repo,
    new FindMessageUseCase(queue),
    sendMessageInto(queue),
    { execute: () => null },
    { execute: () => {} },
    clock,
    events,
  );
  const confirm = new ConfirmAnswerUseCase(repo, answerQuestion);
  return { repo, queue, events, clock, answerQuestion, confirm };
}

it("answers a quiet question without sending the agent a message", () => {
  const s = setup();
  const out = s.answerQuestion.execute(new AnswerQuestionCommand("q1", "yes"));
  expect(out.question).toMatchObject({ status: "answered", answer: "yes" });
  expect(s.repo.get("q1")).toEqual(out.question);
  expect(out.message).toBeUndefined();
  expect(s.queue.messages).toEqual([]);
  expect(s.events.emitted).toEqual([
    { type: "question_answered", question: out.question },
  ]);
});

it("confirms a proposed answer to a quiet question, queuing nothing", () => {
  const s = setup(aQuietQuestion({ proposal }));
  const { question } = s.confirm.execute(
    new ConfirmAnswerCommand("q1", AT, "confirmed"),
  );
  expect(question).toMatchObject({ status: "answered", answer: "yes" });
  expect(s.queue.messages).toEqual([]);
});

it("applies a trusted relay to a quiet question, queuing nothing", () => {
  const question = aQuietQuestion({ proposal });
  const s = setup(question);
  const relay = new RelayAnswerUseCase(
    { execute: () => ({ question, taskId: "t_1" }) },
    { execute: () => true },
    s.confirm,
  );
  const out = relay.execute(
    new RelayAnswerCommand("external:term", "q1", { text: "yes" }),
  );
  expect(out.applied).toBe(true);
  expect(out.question).toMatchObject({ status: "answered", answer: "yes" });
  expect(s.queue.messages).toEqual([]);
});

it("round-trips a quiet question through SQLite, without a message id", () => {
  const dir = mkdtempSync(join(tmpdir(), "quiet-question-"));
  const store = new SqliteDatabase(join(dir, "agents.db"));
  try {
    const question = Question.create(
      {
        id: "q1",
        agent: "worker",
        thread: "chat",
        quiet: true,
        question: "which?",
        options: [],
        multiple: false,
      },
      AT,
    );
    store.questions.add(question);
    const added = store.questions.get("q1");
    expect(added).toEqual(question);
    expect(added?.quiet).toBe(true);
    expect(added).not.toHaveProperty("messageId");

    const answered = Question.answer(question, "a", "human", AT) as Question;
    store.questions.save(answered);
    const saved = store.questions.get("q1");
    expect(saved).toEqual(answered);
    expect(saved).not.toHaveProperty("messageId");
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("finds a question by id, or null", () => {
  const s = setup();
  const find = new FindQuestionUseCase(s.repo);
  expect(find.execute(new FindQuestionQuery("q1"))).toEqual(s.repo.get("q1"));
  expect(find.execute(new FindQuestionQuery("nope"))).toBeNull();
});

it("withdraws a pending quiet question as dismissed", () => {
  const s = setup();
  const withdraw = new WithdrawQuestionUseCase(s.repo, s.clock);
  const out = withdraw.execute(new WithdrawQuestionCommand("q1"));
  expect(out).toMatchObject({
    status: "answered",
    answeredBy: "cancel",
    answeredAt: AT,
  });
  expect(s.repo.get("q1")).toEqual(out);
});

it("withdraws nothing when the question is not pending", () => {
  const answered = aQuietQuestion({ status: "answered", answer: "a" });
  const s = setup(answered);
  const before = s.repo.get("q1");
  const withdraw = new WithdrawQuestionUseCase(s.repo, s.clock);
  expect(withdraw.execute(new WithdrawQuestionCommand("q1"))).toBeNull();
  expect(withdraw.execute(new WithdrawQuestionCommand("nope"))).toBeNull();
  expect(s.repo.get("q1")).toEqual(before);
});

it("does not withdraw a question that is not quiet", () => {
  const s = setup(aQuestion());
  const withdraw = new WithdrawQuestionUseCase(s.repo, s.clock);
  expect(withdraw.execute(new WithdrawQuestionCommand("q1"))).toBeNull();
  expect(s.repo.get("q1")?.status).toBe("pending");
});
