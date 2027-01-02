// Quiet questions over the real store, with the use cases `main` wires.
import { afterEach, beforeEach, expect, it } from "vitest";
import { AskQuestionsCommand } from "../../../src/core/question/commands/ask-questions/ask-questions.command.ts";
import { AnswerQuestionCommand } from "../../../src/core/question/commands/answer-question/answer-question.command.ts";
import { WithdrawQuestionCommand } from "../../../src/core/question/commands/withdraw-question/withdraw-question.command.ts";
import { FindQuestionQuery } from "../../../src/core/question/queries/find-question/find-question.query.ts";
import { ApplyTaskChangesCommand } from "../../../src/core/task/commands/apply-task-changes/apply-task-changes.command.ts";
import { WithdrawTaskQuestionCommand } from "../../../src/core/task/commands/withdraw-task-question/withdraw-task-question.command.ts";
import { Task } from "../../../src/core/task/domain/model/task.ts";
import type { TaskChange } from "../../../src/core/task/domain/model/task-change.ts";
import { askedQuestion } from "../../../src/core/task/domain/model/task-event.ts";
import { FindQuietQuestionQuery } from "../../../src/core/task/queries/find-quiet-question/find-quiet-question.query.ts";
import { Harness } from "../../harness.ts";
import { enqueue } from "../../support/messages.ts";
import { seedTask } from "../../support/seed-task.ts";
import { subscribe, waitingNow } from "../../support/subscriptions.ts";
import { commitTurn, taskPorts } from "../../support/tasks.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

const thread = Task.threadOf("a");

/** A task of `worker`, asked for by `boss`, with its turn claimed. */
function running() {
  const tasks = taskPorts(h.store);
  seedTask(h.store.tasks, {
    id: "a",
    agent: "worker",
    requestedBy: "boss",
    replyThread: "chat",
    input: "go",
  });
  const trigger = enqueue(h.store, {
    thread,
    from: "boss",
    to: "worker",
    kind: "task",
    body: "go",
    hops: 0,
  });
  h.store.claimNext("worker");
  tasks.startTaskRun.execute({ message: trigger });
  const apply = (change: TaskChange) =>
    tasks.applyTaskChanges.execute(new ApplyTaskChangesCommand([change]));
  const commit = (taskOps: TaskChange[] = []) =>
    commitTurn(
      h.store,
      {
        trigger,
        agent: "worker",
        output: "done for now",
        outgoing: [],
        toolCalls: [],
        taskOps,
      },
      tasks,
    );
  const state = () => h.store.tasks.get("a")?.state;
  /** What is still queued for the task's agent. */
  const queued = () =>
    h.store
      .activeBefore("9999")
      .filter((m) => m.thread === thread && m.status === "queued");
  return { tasks, trigger, apply, commit, state, queued };
}

const ASK: TaskChange = {
  op: "update",
  taskId: "a",
  state: "input-required",
  message: "ship it?",
  quiet: true,
};
const REPLY: TaskChange = {
  op: "reply",
  taskId: "a",
  from: "boss",
  message: "approve",
};

const find = (s: ReturnType<typeof running>) =>
  s.tasks.findQuietQuestion.execute(new FindQuietQuestionQuery("a"));

it("asks while a turn runs, survives its commit, and takes the answer", () => {
  const s = running();
  s.apply(ASK);
  s.commit();
  expect(s.state()).toBe("input-required");
  expect(askedQuestion(h.store.tasks.events("a", 0, 100))).toBe("ship it?");

  expect(s.apply(REPLY).queued).toEqual([]);
  expect(s.state()).toBe("working");
  expect(s.queued()).toEqual([]);
  expect(find(s)).toMatchObject({
    question: "ship it?",
    open: false,
    reply: { from: "boss", message: "approve" },
  });
});

it("tells the agent when the question its turn held can no longer be asked", () => {
  const s = running();
  s.apply(ASK);
  s.commit([
    { op: "update", taskId: "a", state: "input-required", message: "mine?" },
  ]);
  expect(askedQuestion(h.store.tasks.events("a", 0, 100))).toBe("ship it?");
  expect(s.queued().map((m) => [m.to, m.body])).toEqual([
    ["worker", expect.stringContaining("Your question was not asked")],
  ]);
});

it("takes the question back with no message", () => {
  const s = running();
  s.apply(ASK);
  s.commit();
  const seq = find(s)?.seq as number;
  expect(
    s.tasks.withdrawTaskQuestion.execute(
      new WithdrawTaskQuestionCommand("a", seq),
    ),
  ).toBe(true);
  expect(s.state()).toBe("working");
  expect(s.queued()).toEqual([]);
  expect(find(s)).toEqual({ seq, question: "ship it?", open: false });
});

it("shows a quiet task question to a subscriber like any other", () => {
  const s = running();
  const who = { caller: "boss", session: "s1" };
  subscribe(h.store, who, "task:a");
  s.apply(ASK);
  expect(waitingNow(h.store, who)).toEqual([
    "task a (worker) asks a question: get_task, then reply_task",
  ]);
});

it("keeps the task open for a quiet question to the human, and answers it silently", () => {
  const s = running();
  s.tasks.askQuestions.execute(
    new AskQuestionsCommand([
      {
        id: "q1",
        agent: "worker",
        thread,
        question: "ship it?",
        options: ["approve", "reject"],
        multiple: false,
        quiet: true,
      },
    ]),
  );
  s.commit();
  expect(s.state()).toBe("working");

  const out = s.tasks.answerQuestion.execute(
    new AnswerQuestionCommand("q1", "approve"),
  );
  expect(out.message).toBeUndefined();
  expect(s.queued()).toEqual([]);
  expect(
    s.tasks.findQuestion.execute(new FindQuestionQuery("q1")),
  ).toMatchObject({ status: "answered", answer: "approve", quiet: true });
  expect(
    s.tasks.withdrawQuestion.execute(new WithdrawQuestionCommand("q1")),
  ).toBeNull();
});
