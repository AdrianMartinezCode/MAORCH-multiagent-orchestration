import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FsAgentFolderReader as Agent } from "../src/adapters/out/definitions/fs-agent-folder.reader.ts";
import { FakeModel } from "../src/adapters/out/fake/fake-model.ts";
import { EventBus } from "../src/adapters/out/memory/event-bus.ts";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import { toAction } from "../src/core/engine/tool-call/bus-tools.ts";
import { AnswerQuestionCommand } from "../src/core/question/commands/answer-question/answer-question.command.ts";
import { InvalidAnswerError } from "../src/core/question/domain/errors/invalid-answer.error.ts";
import type { QuestionAnswer } from "../src/core/question/domain/model/question.ts";
import type { EventPublisher } from "../src/core/shared/event.publisher.ts";
import type { LiveEvent } from "../src/core/shared/live-event.ts";
import { main } from "../src/main/cli-main.ts";
import { nativeRunnerModule } from "../src/main/engine.module.ts";
import { systemClock } from "./clock.ts";
import {
  crashOnNextCommit,
  Harness,
  lastToolResult,
  text,
  toolCall,
} from "./harness.ts";
import { hostPorts } from "./ports.ts";
import { prolog, RULES_DIR } from "./prolog.ts";
import { fsProject, projectDeps } from "./support/agents.ts";
import { createApp } from "./support/app.ts";
import { approvalApi, taskApi, taskPorts } from "./support/tasks.ts";
import { withToolCalls } from "./support/tool-calls.ts";

let h: Harness;
beforeEach(() => {
  h = new Harness();
});
afterEach(() => h.cleanup());

const ask = (args: Record<string, unknown>) => toolCall("ask_human", args);

/** A planner turn that asks one question; returns the trigger and the question. */
async function asked(args: Record<string, unknown>, events?: EventPublisher) {
  const { runner, fake } = h.setup(
    { planner: [[ask(args)], [text("Asked.")]] },
    events ? { events } : {},
  );
  const trigger = h.fromHuman("planner", "decide something");
  await runner.runOnce();
  const [question] = h.store.questions.pending();
  if (!question) throw new Error("the turn asked no question");
  return { trigger, question, fake };
}

describe("ask_human arguments (ADR 0055)", () => {
  const parse = (args: Record<string, unknown>) =>
    toAction({ id: "c", name: "ask_human", args });

  it("trims options, and multiple needs two or more", () => {
    expect(
      parse({ question: "Q?", options: [" a ", "b"], multiple: true }),
    ).toEqual({
      action: {
        kind: "ask_human",
        question: "Q?",
        options: ["a", "b"],
        multiple: true,
      },
    });
    expect(
      parse({ question: "Q?", options: ["a"], multiple: true }),
    ).toMatchObject({
      action: { multiple: false },
    });
    expect(parse({ question: "Q?" })).toMatchObject({
      action: { options: [] },
    });
  });

  it.each([
    [{}, /'question'/],
    [{ question: "Q", options: "a" }, /'options'/],
    [{ question: "Q", options: ["a", " a"] }, /'options'/],
    [
      { question: "Q", options: ["1", "2", "3", "4", "5", "6", "7"] },
      /'options'/,
    ],
    [{ question: "Q", multiple: "yes" }, /'multiple'/],
  ])("rejects %j", (args, error) => {
    expect(parse(args)).toEqual({ error: expect.stringMatching(error) });
  });
});

describe("a native agent asks", () => {
  it("stores a pending question at commit and tells the agent to end its turn", async () => {
    const events = new EventBus();
    const seen: LiveEvent[] = [];
    events.subscribe((e) => seen.push(e));
    const { trigger, question, fake } = await asked(
      { question: "Ship it?", options: ["Approve", "Reject"] },
      events,
    );
    expect(question).toMatchObject({
      agent: "planner",
      thread: trigger.thread,
      messageId: trigger.id,
      question: "Ship it?",
      options: ["Approve", "Reject"],
      multiple: false,
      status: "pending",
    });
    expect(lastToolResult(fake("planner").requests[1]?.messages ?? [])).toBe(
      `asked (question ${question?.id}); end your turn, the answer arrives as a message`,
    );
    expect(seen.find((e) => e.type === "question_asked")).toMatchObject({
      question,
    });
    expect(
      h.store.logReader
        .read()
        .some((r) => r.type === "audit" && r.entry.action === "ask_human"),
    ).toBe(true);
  });

  it("a turn that fails before commit leaves no question", async () => {
    h.writeAgent("planner", []);
    const trigger = h.fromHuman("planner", "go");
    const gate = prolog(join(h.root, "agents")).gate;
    const project = fsProject(join(h.root, "agents"));
    const clock = systemClock;
    // One store for the runner and its commit, as `main` wires them.
    const store = crashOnNextCommit(h.store);
    const deps = {
      clock,
      store,
      gate,
      ...hostPorts,
      ...projectDeps(project),
      approvals: approvalApi({ store: h.store }),
      tasks: taskApi({
        store,
        gate,
        project,
        clock,
        ...hostPorts,
      }),
      models: {
        get: () => new FakeModel([[ask({ question: "Q?" })], [text("ok")]]),
      },
    };
    const { native } = nativeRunnerModule(withToolCalls(deps));
    await expect(
      native.deliver(
        trigger,
        new Agent({ dir: join(h.root, "agents", "planner") }),
      ),
    ).resolves.toMatchObject({ error: "crash before commit" });
    expect(h.store.questions.pending()).toEqual([]);
  });
});

describe("answering", () => {
  it("sends the answer to the agent in the thread, caused by the asking message", async () => {
    const { trigger, question } = await asked({
      question: "Ship it?",
      options: ["Approve", "Reject"],
    });
    const events = new EventBus();
    const seen: string[] = [];
    events.subscribe((e) => seen.push(e.type));
    const { message } = taskPorts(h.store, events).answerQuestion.execute(
      new AnswerQuestionCommand(question.id, { choices: ["Approve"] }),
    );
    expect(message).toMatchObject({
      from: "human",
      to: "planner",
      thread: trigger.thread,
      kind: "reply",
      cause: trigger.id,
      body: `Answer to your question ${question.id} ("Ship it?"): Approve`,
    });
    expect(h.store.questions.get(question.id)).toMatchObject({
      status: "answered",
      answer: "Approve",
    });
    expect(seen).toEqual(["question_answered", "message_queued"]);
    expect(() =>
      taskPorts(h.store).answerQuestion.execute(
        new AnswerQuestionCommand(question.id, { text: "again" }),
      ),
    ).toThrow(expect.objectContaining({ kind: "conflict" }));
  });

  it("checks choices against the options; free text is always allowed", async () => {
    const { question } = await asked({
      question: "Which?",
      options: ["a", "b", "c"],
      multiple: true,
    });
    const id = question.id;
    const fail = (a: QuestionAnswer) => {
      try {
        taskPorts(h.store).answerQuestion.execute(
          new AnswerQuestionCommand(id, a),
        );
      } catch (e) {
        return e instanceof InvalidAnswerError ? e.kind : e;
      }
    };
    expect(fail({ choices: ["z"] })).toBe("invalid");
    expect(fail({})).toBe("invalid");
    expect(fail({ text: "  " })).toBe("invalid");
    const { question: done } = taskPorts(h.store).answerQuestion.execute(
      new AnswerQuestionCommand(id, {
        choices: ["a", "c"],
        text: "and quickly",
      }),
    );
    expect(done.answer).toBe("a, c — and quickly");
  });

  it("takes one option when the question is not multiple", async () => {
    const { question } = await asked({
      question: "Which?",
      options: ["a", "b"],
    });
    expect(() =>
      taskPorts(h.store).answerQuestion.execute(
        new AnswerQuestionCommand(question.id, { choices: ["a", "b"] }),
      ),
    ).toThrow(/takes one option/);
  });
});

describe("GET and POST /api/questions", () => {
  const app = () =>
    createApp({
      ids: systemIds,
      clock: systemClock,
      store: h.store,
      agentsDir: join(h.root, "agents"),
      token: "t",
      port: 7777,
      rulesDir: RULES_DIR,
      ...prolog(join(h.root, "agents")),
    });
  const req = (path: string, init: RequestInit = {}, token = "t") =>
    app().request(`http://127.0.0.1:7777${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
    });

  it("lists pending questions and answers one, with 400, 404, 409 and the token", async () => {
    const { question } = await asked({
      question: "Ship it?",
      options: ["Approve", "Reject"],
    });
    const id = question.id;
    expect(await (await req("/api/questions")).json()).toMatchObject([
      { id, question: "Ship it?" },
    ]);
    expect((await req("/api/questions", {}, "wrong")).status).toBe(401);
    const post = (body: unknown, qid = id) =>
      req(`/api/questions/${qid}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
    expect((await post({ choices: "Approve" })).status).toBe(400);
    expect((await post({ choices: ["Maybe"] })).status).toBe(400);
    expect((await post({ text: "x" }, "nope")).status).toBe(404);
    const planner = async () =>
      ((await (await req("/api/agents")).json()) as { id: string }[]).find(
        (x) => x.id === "planner",
      );
    expect(await planner()).toMatchObject({ state: "waiting", pending: 1 });
    const ok = await post({ choices: ["Reject"], text: "not yet" });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      status: "answered",
      answer: "Reject — not yet",
    });
    expect((await post({ text: "x" })).status).toBe(409);
    expect(await (await req("/api/questions")).json()).toEqual([]);
    expect(await planner()).toMatchObject({ pending: 0 });
  });
});

describe("cli questions and answer", () => {
  it("lists a question and answers it with an option or free text", async () => {
    const { question } = await asked({
      question: "Ship it?",
      options: ["Approve", "Reject"],
    });
    h.store.close();
    const out: string[] = [];
    const cli = (...args: string[]) =>
      main([...args, "--db", h.dbPath, "--agents", join(h.root, "agents")], {
        out: (l) => out.push(l),
        err: (l) => out.push(l),
      });
    expect(await cli("questions")).toBe(0);
    expect(out.at(-1)).toBe(
      `${question.id}  planner  Ship it?  [Approve | Reject]  (thread ${question.thread})`,
    );
    expect(await cli("answer", question.id, "Approve")).toBe(0);
    expect(out.at(-1)).toBe(`answered ${question.id}: planner gets "Approve"`);
    expect(await cli("answer", question.id, "again")).toBe(1);
    expect(await cli("answer", question.id)).toBe(2);
    expect(await cli("questions")).toBe(0);
    expect(out.at(-1)).toBe("no pending questions");
    h.store = new SqliteDatabase(h.dbPath);
  });
});
