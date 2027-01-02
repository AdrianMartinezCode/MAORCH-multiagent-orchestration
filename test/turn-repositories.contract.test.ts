// The behaviour every `TurnRepository`, `SessionRepository` and `TurnReader`
// has; SQLite is the reference.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import type { AuditEntry } from "../src/core/gate/domain/model/audit-entry.ts";
import type { Message } from "../src/core/message/domain/model/message.ts";
import type { SessionTotals } from "../src/core/turn/domain/model/claude-session.ts";
import type { TurnRecord } from "../src/core/turn/domain/model/turn.ts";
import type { TurnStep } from "../src/core/turn/domain/model/turn-step.ts";
import type { SessionRepository } from "../src/core/turn/ports/out/session.repository.ts";
import type { TurnReader } from "../src/core/turn/ports/out/turn.reader.ts";
import type { TurnRepository } from "../src/core/turn/ports/out/turn.repository.ts";
import { aMessage } from "./core/fakes/a-message.ts";
import { InMemoryTurnReader } from "./core/fakes/in-memory-turn.reader.ts";

/** What the reader reads that the turn and session repositories do not write. */
interface Seed {
  enqueue(message: Message): void;
  claim(agent: string): void;
  complete(id: string): void;
  fail(id: string, reason: string): void;
  audit(entry: AuditEntry): void;
}

type Opened = {
  turns: TurnRepository;
  sessions: SessionRepository;
  reader: TurnReader;
  seed: Seed;
  close: () => void;
};

const implementations: [string, () => Opened][] = [
  [
    "in memory",
    () => {
      const reader = new InMemoryTurnReader();
      return {
        turns: reader.turns,
        sessions: reader.sessions,
        reader,
        seed: reader,
        close: () => {},
      };
    },
  ],
  [
    "SQLite",
    () => {
      const dir = mkdtempSync(join(tmpdir(), "turns-contract-"));
      const store = new SqliteDatabase(join(dir, "agents.db"));
      return {
        turns: store.turns,
        sessions: store.sessions,
        reader: store.turnReader,
        seed: {
          enqueue: (message) => store.enqueue(message),
          claim: (agent) => void store.claimNext(agent),
          complete: (id) => store.complete(id),
          fail: (id, reason) => store.fail(id, reason),
          audit: (entry) => store.audit(entry),
        },
        close: () => {
          store.close();
          rmSync(dir, { recursive: true, force: true });
        },
      };
    },
  ],
];

const T0 = "2030-01-01T00:00:00.000Z";
const T1 = "2030-01-02T00:00:00.000Z";
const T2 = "2030-01-03T00:00:00.000Z";

const at = (iso: string) => vi.setSystemTime(new Date(iso));

const aTurn = (over: Partial<TurnRecord> = {}): TurnRecord => ({
  messageId: "m1",
  agent: "worker",
  outputText: "done",
  toolCalls: [],
  ...over,
});

const tool = (name: string, parent?: string): TurnStep => ({
  kind: "tool_call",
  name,
  args: {},
  ...(parent && { parent }),
});

const STEPS: TurnStep[] = [
  { kind: "model_call", round: 1, text: "hi", calls: ["Agent"] },
  { kind: "route", router: "r", rule: "default", target: "m" },
  {
    kind: "tool_call",
    id: "a1",
    name: "Agent",
    args: { subagent_type: "Explore" },
    decision: { decision: "allow", rule: "ok" },
  },
  { kind: "model_call", round: 1, parent: "a1", text: "found" },
  tool("Read", "a1"),
  tool("send_message"),
  tool("Task"),
];

const totals: SessionTotals = {
  sessionId: "s-1",
  costUsd: 0.5,
  input: 10,
  cached: 2,
  output: 3,
};

describe.each(implementations)("turn persistence contract: %s", (_n, open) => {
  let opened: Opened;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(T0);
    opened = open();
  });

  afterEach(() => {
    opened.close();
    vi.useRealTimers();
  });

  describe("TurnRepository", () => {
    it("gives back a saved turn's steps in order", () => {
      opened.turns.save(aTurn(), STEPS);

      expect(opened.turns.steps("m1")).toStrictEqual(STEPS);
    });

    it("has no steps for an unknown message", () => {
      opened.turns.save(aTurn(), STEPS);

      expect(opened.turns.steps("nope")).toEqual([]);
      expect(opened.turns.subagentSteps("nope")).toEqual([]);
    });

    it("gives only subagent tool calls and steps with a parent as subagent steps", () => {
      opened.turns.save(aTurn(), STEPS);

      expect(opened.turns.subagentSteps("m1")).toStrictEqual([
        STEPS[2],
        STEPS[3],
        STEPS[4],
        STEPS[6],
      ]);
    });
  });

  describe("SessionRepository", () => {
    const first = { id: "s-1", promptHash: "h" };

    it("finds nothing before a session is saved", () => {
      expect(opened.sessions.find("worker", "chat")).toBeNull();
    });

    it("finds the saved session of that agent and thread only", () => {
      opened.sessions.save("worker", "chat", first);

      expect(opened.sessions.find("worker", "chat")).toStrictEqual(first);
      expect(opened.sessions.find("boss", "chat")).toBeNull();
      expect(opened.sessions.find("worker", "else")).toBeNull();
    });

    it("keeps the totals when the session is saved again", () => {
      const next = { id: "s-2", promptHash: null };
      opened.sessions.save("worker", "chat", first);
      opened.sessions.saveTotals("worker", "chat", totals);

      opened.sessions.save("worker", "chat", next);

      expect(opened.sessions.find("worker", "chat")).toStrictEqual({
        ...next,
        totals,
      });
    });

    it("stores nothing on saving totals without a saved session", () => {
      opened.sessions.saveTotals("worker", "chat", totals);

      expect(opened.sessions.find("worker", "chat")).toBeNull();
    });

    it("clears the session of that agent and thread only", () => {
      opened.sessions.save("worker", "chat", first);
      opened.sessions.save("worker", "else", first);
      opened.sessions.save("boss", "chat", first);

      opened.sessions.clear("worker", "chat");

      expect(opened.sessions.find("worker", "chat")).toBeNull();
      expect(opened.sessions.find("worker", "else")).toStrictEqual(first);
      expect(opened.sessions.find("boss", "chat")).toStrictEqual(first);
    });
  });

  describe("TurnReader", () => {
    const enqueue = (id: string, to = "worker") =>
      opened.seed.enqueue({
        id,
        thread: "chat",
        from: "boss",
        to,
        kind: "task",
        body: `body of ${id}`,
        hops: 0,
        createdAt: T0,
      });

    const turn = (
      messageId: string,
      over: Partial<TurnRecord> = {},
      steps: TurnStep[] = [],
    ) => {
      const agent = over.agent ?? "worker";
      enqueue(messageId, agent);
      opened.seed.claim(agent);
      opened.seed.complete(messageId);
      opened.turns.save(aTurn({ messageId, ...over }), steps);
    };

    it("has no activity for an unknown agent", () => {
      turn("m1");

      expect(opened.reader.activity("ghost")).toEqual({
        sessions: [],
        pending: [],
        turns: [],
      });
    });

    it("lists the agent's sessions newest first", () => {
      at(T1);
      opened.sessions.save("worker", "b", { id: "s-b", promptHash: null });
      at(T0);
      opened.sessions.save("worker", "a", { id: "s-a", promptHash: "h" });
      opened.sessions.save("boss", "a", { id: "s-x", promptHash: null });

      expect(opened.reader.activity("worker").sessions).toStrictEqual([
        { thread: "b", sessionId: "s-b", promptHash: null, updatedAt: T1 },
        { thread: "a", sessionId: "s-a", promptHash: "h", updatedAt: T0 },
      ]);
    });

    it("lists the queued and claimed messages to the agent in queue order", () => {
      for (const id of ["done", "failed", "z-claimed", "a-queued"]) enqueue(id);
      enqueue("other", "boss");
      opened.seed.claim("worker");
      opened.seed.complete("done");
      opened.seed.fail("failed", "no");
      opened.seed.claim("worker");

      const { pending } = opened.reader.activity("worker");

      expect(pending.map((m) => [m.id, m.status, m.attempts])).toEqual([
        ["z-claimed", "claimed", 1],
        ["a-queued", "queued", 0],
      ]);
      expect(pending[1]).toStrictEqual(
        aMessage({
          id: "a-queued",
          body: "body of a-queued",
          createdAt: T0,
        }),
      );
    });

    it("describes a turn with its trigger, step count and audit entries", () => {
      const metrics = {
        inputTokens: 5,
        cachedTokens: 0,
        outputTokens: 1,
        durationMs: 9,
      };
      const entry: AuditEntry = {
        agent: "worker",
        action: "send_message",
        args: { to: "boss" },
        decision: "allow",
        rule: "r",
        messageId: "m1",
      };
      opened.seed.audit(entry);
      opened.seed.audit({ ...entry, messageId: "elsewhere" });
      opened.seed.audit({ ...entry, action: "create_task" });
      turn("m1", { metrics }, STEPS);

      expect(opened.reader.activity("worker").turns).toStrictEqual([
        {
          messageId: "m1",
          thread: "chat",
          from: "boss",
          trigger: "body of m1",
          output: "done",
          at: T0,
          stepCount: STEPS.length,
          audit: [entry, { ...entry, action: "create_task" }],
          metrics,
        },
      ]);
    });

    it("leaves metrics out of a turn that has none", () => {
      turn("m1");

      expect(opened.reader.activity("worker").turns[0]).not.toHaveProperty(
        "metrics",
      );
    });

    it("lists the agent's turns newest first, ties by queue order, up to the limit", () => {
      at(T2);
      turn("new");
      at(T0);
      turn("old");
      at(T1);
      turn("tie-z");
      turn("tie-a");
      turn("other", { agent: "boss" });
      const ids = (limit?: number) =>
        opened.reader.activity("worker", limit).turns.map((t) => t.messageId);

      expect(ids()).toEqual(["new", "tie-a", "tie-z", "old"]);
      expect(ids(2)).toEqual(["new", "tie-a"]);
    });

    it("gives the answer of the agent's last turn in a thread", () => {
      expect(opened.reader.lastAnswer("t1", "worker")).toBeUndefined();
      at(T0);
      turn("old", { outputText: "first" });
      at(T1);
      turn("new", { outputText: "last" });
      turn("other", { agent: "boss" });
      const thread = opened.reader.activity("worker").turns[0]?.thread ?? "";

      expect(opened.reader.lastAnswer(thread, "worker")).toBe("last");
      expect(opened.reader.lastAnswer("elsewhere", "worker")).toBeUndefined();
    });

    it("lists 20 turns when no limit is given", () => {
      for (let i = 1; i <= 21; i++) turn(`m${i}`);

      expect(opened.reader.activity("worker").turns).toHaveLength(20);
    });

    it("gives the steps of the agent's turn", () => {
      turn("m1", {}, STEPS);
      turn("empty");

      expect(opened.reader.turnSteps("worker", "m1")).toStrictEqual(STEPS);
      expect(opened.reader.turnSteps("worker", "empty")).toEqual([]);
    });

    it("has no steps for another agent's turn or an unknown message", () => {
      turn("m1", {}, STEPS);

      expect(opened.reader.turnSteps("boss", "m1")).toBeUndefined();
      expect(opened.reader.turnSteps("worker", "nope")).toBeUndefined();
    });
  });
});
