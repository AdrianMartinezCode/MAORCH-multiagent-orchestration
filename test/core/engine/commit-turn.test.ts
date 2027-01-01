// Pins what `commitTurn` writes and publishes, and in which order (ADR 0014).

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { SqliteUnitOfWork } from "../../../src/adapters/out/sqlite/sqlite-unit-of-work.ts";
import {
  CommitTurnCommand,
  type TurnCommit,
} from "../../../src/core/engine/commit-turn/commit-turn.command.ts";
import { CommitTurnUseCase } from "../../../src/core/engine/commit-turn/commit-turn.use-case.ts";
import type { AuditEntry } from "../../../src/core/gate/domain/model/audit-entry.ts";
import type { AuditLog } from "../../../src/core/gate/ports/out/audit.log.ts";
import type { EndedThread } from "../../../src/core/message/domain/model/ended-thread.ts";
import type { Message } from "../../../src/core/message/domain/model/message.ts";
import type { AnnounceEndedThreadsPort } from "../../../src/core/message/ports/in/announce-ended-threads.port.ts";
import type { SendMessagePort } from "../../../src/core/message/ports/in/send-message.port.ts";
import type { MessageQueue } from "../../../src/core/message/ports/out/message.queue.ts";
import type {
  NewQuestion,
  Question,
} from "../../../src/core/question/domain/model/question.ts";
import type { AskQuestionsPort } from "../../../src/core/question/ports/in/ask-questions.port.ts";
import type { EventPublisher } from "../../../src/core/shared/event.publisher.ts";
import type { UnitOfWork } from "../../../src/core/shared/unit-of-work.ts";
import type { ApplyTaskChangesPort } from "../../../src/core/task/ports/in/apply-task-changes.port.ts";
import type { SettleTaskRunPort } from "../../../src/core/task/ports/in/settle-task-run.port.ts";
import type { TurnMetrics } from "../../../src/core/turn/domain/model/turn-metrics.ts";
import type { TurnRepository } from "../../../src/core/turn/ports/out/turn.repository.ts";
import { enqueue } from "../../support/messages.ts";
import { taskPorts } from "../../support/tasks.ts";

const message = (id: string): Message => ({
  id,
  thread: "t1",
  from: "planner",
  to: "writer",
  kind: "tell",
  body: id,
  hops: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
});

const newQuestion = (id: string): NewQuestion => ({
  id,
  agent: "planner",
  thread: "t1",
  messageId: "trigger",
  question: id,
  options: [],
  multiple: false,
});

const ended = (thread: string): EndedThread => ({
  thread,
  ids: [`${thread}-m`],
  approvals: [],
  questions: [],
});

const auditRow = (action: string): AuditEntry => ({
  agent: "planner",
  action,
  args: {},
  decision: "allow",
  rule: "x/0",
});

const turnCommit = (over: Partial<TurnCommit> = {}): TurnCommit => ({
  trigger: message("trigger"),
  agent: "planner",
  output: "done",
  toolCalls: [],
  outgoing: [
    {
      thread: "t1",
      from: "planner",
      to: "writer",
      kind: "tell",
      body: "s1",
      hops: 1,
    },
    {
      thread: "t1",
      from: "planner",
      to: "writer",
      kind: "tell",
      body: "s2",
      hops: 1,
    },
  ],
  audit: [auditRow("a1"), auditRow("a2")],
  questions: [newQuestion("q1"), newQuestion("q2")],
  ...over,
});

type Writes = {
  unitOfWork: UnitOfWork;
  audit: Pick<AuditLog, "audit">;
  turns: Pick<TurnRepository, "save">;
  queue: Pick<MessageQueue, "complete">;
};

type Asked = {
  sendMessage: SendMessagePort;
  askQuestions: AskQuestionsPort;
  applyTaskChanges: ApplyTaskChangesPort;
  settleTaskRun: SettleTaskRunPort;
  announceEndedThreads: AnnounceEndedThreadsPort;
};

const run = (
  w: Writes,
  turn: TurnCommit,
  tasks: Asked,
  events: EventPublisher,
): Message[] =>
  new CommitTurnUseCase(
    w.unitOfWork,
    w.audit,
    w.turns,
    w.queue,
    tasks.sendMessage,
    tasks.askQuestions,
    tasks.applyTaskChanges,
    tasks.settleTaskRun,
    tasks.announceEndedThreads,
    events,
  ).execute(new CommitTurnCommand(turn));

/** Typed fakes of every port, all writing to one call log. */
function fakes(opts: { settleThrows?: Error } = {}) {
  const log: string[] = [];
  const writes: Writes = {
    unitOfWork: {
      run: (work) => {
        log.push("begin");
        const result = work();
        log.push("commit");
        return result;
      },
    },
    audit: {
      audit: (e) => {
        log.push(`audit ${e.action}`);
      },
    },
    turns: {
      save: () => {
        log.push("turns.save");
      },
    },
    queue: {
      complete: (id) => {
        log.push(`complete ${id}`);
      },
    },
  };
  const tasks: Asked = {
    sendMessage: {
      execute: ({ message: m }) => {
        log.push(`sendMessage ${m.body} cause=${m.cause}`);
        return message(m.body);
      },
    },
    askQuestions: {
      execute: ({ questions }): Question[] => {
        log.push("askQuestions");
        return questions.map((q) => ({
          ...q,
          status: "pending",
          createdAt: "2026-01-01T00:00:00.000Z",
        }));
      },
    },
    applyTaskChanges: {
      execute: () => {
        log.push("applyTaskChanges");
        return { queued: [message("applied")], cancelled: [ended("c1")] };
      },
    },
    settleTaskRun: {
      execute: ({ costUsd }) => {
        log.push(`settleTaskRun cost=${costUsd}`);
        if (opts.settleThrows) throw opts.settleThrows;
        return { notice: message("notice"), ended: [ended("e1")] };
      },
    },
    announceEndedThreads: {
      execute: ({ ended: list }) => {
        log.push(`announce ${list.map((e) => e.thread).join(",")}`);
      },
    },
  };
  const events: EventPublisher = {
    publish: (body) => {
      if (body.type === "question_asked") {
        log.push(`question_asked ${body.question.id}`);
      } else if (body.type === "message_queued") {
        log.push(`message_queued ${body.message.id}`);
      } else {
        log.push(body.type);
      }
    },
  };
  return { log, writes, tasks, events };
}

const metrics = (costUsd: number): TurnMetrics => ({
  costUsd,
  inputTokens: 0,
  cachedTokens: 0,
  outputTokens: 0,
  durationMs: 0,
});

describe("commit-turn use case", () => {
  it("writes in order inside one transaction, then publishes after the commit", () => {
    const f = fakes();
    const out = run(
      f.writes,
      turnCommit({ metrics: metrics(5), chargedUsd: 2 }),
      f.tasks,
      f.events,
    );
    expect(f.log).toEqual([
      "begin",
      "audit a1",
      "audit a2",
      "sendMessage s1 cause=trigger",
      "sendMessage s2 cause=trigger",
      "askQuestions",
      "turns.save",
      "complete trigger",
      "applyTaskChanges",
      "settleTaskRun cost=3",
      "commit",
      "question_asked q1",
      "question_asked q2",
      "announce c1,e1",
      "message_queued s1",
      "message_queued s2",
      "message_queued applied",
      "message_queued notice",
    ]);
    expect(out).toEqual(["s1", "s2", "applied", "notice"].map(message));
  });

  it("settles a cost of 0 when more was already charged than the turn cost", () => {
    const f = fakes();
    run(
      f.writes,
      turnCommit({ metrics: metrics(1), chargedUsd: 2 }),
      f.tasks,
      f.events,
    );
    expect(f.log).toContain("settleTaskRun cost=0");
  });

  it("publishes and announces nothing when the last step throws", () => {
    const boom = new Error("settle failed");
    const f = fakes({ settleThrows: boom });
    expect(() => run(f.writes, turnCommit(), f.tasks, f.events)).toThrow(boom);
    expect(f.log.at(-1)).toBe("settleTaskRun cost=0");
    expect(f.log).not.toContain("commit");
  });

  it("rolls back audit, sent message, turn and claim together on SQLite", () => {
    const dir = mkdtempSync(join(tmpdir(), "commit-turn-"));
    const path = join(dir, "agents.db");
    const store = new SqliteDatabase(path);
    try {
      enqueue(store, {
        thread: "t1",
        from: "human",
        to: "planner",
        kind: "tell",
        body: "go",
        hops: 0,
      });
      const trigger = store.claimNext("planner");
      if (!trigger) throw new Error("no message");
      const tasks: Asked = {
        ...taskPorts(store),
        settleTaskRun: {
          execute: () => {
            throw new Error("settle failed");
          },
        },
      };
      const turn = turnCommit({
        trigger,
        questions: [],
        steps: [{ kind: "model_call", round: 0, text: "done" }],
      });
      const { events, log } = fakes();
      const writes: Writes = {
        unitOfWork: new SqliteUnitOfWork(store),
        audit: store,
        turns: store.turns,
        queue: store,
      };
      expect(() => run(writes, turn, tasks, events)).toThrow("settle failed");

      const raw = new Database(path, { readonly: true });
      expect(raw.prepare("SELECT * FROM audit").all()).toEqual([]);
      raw.close();
      expect(
        store.logReader
          .read()
          .flatMap((r) => (r.type === "message" ? [r.message.id] : [])),
      ).toEqual([trigger.id]);
      expect(store.turnReader.activity("planner").turns).toEqual([]);
      expect(store.turns.steps(trigger.id)).toEqual([]);
      expect(store.get(trigger.id)?.status).toBe("claimed");
      expect(log).toEqual([]);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
