import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import type {
  DecisionFilter,
  DecisionRecord,
} from "../../../src/core/gate/domain/model/decision-record.ts";
import type { DecisionReader } from "../../../src/core/gate/ports/out/decision.reader.ts";
import { aDecision } from "../fakes/a-decision.ts";
import { aMessage } from "../fakes/a-message.ts";
import { FakeDecisionReader } from "../fakes/fake-decision.reader.ts";

const day = (n: number) => `2026-01-0${n}T00:00:00.000Z`;

/** A row whose id and day are `n`. */
const row = (n: number, over: Partial<DecisionRecord>) =>
  aDecision({ id: n, at: day(n), ...over });

const ROWS: DecisionRecord[] = [
  row(1, {
    messageId: "m1",
    threadId: "t1",
    layer: "decide_rule",
    base: { decision: "allow", rule: "can_message/2" },
    facts: ["tainted"],
  }),
  row(2, {
    agent: "worker",
    decision: "deny",
    rule: "no_heldout",
    layer: "team",
    messageId: "m2",
    threadId: "t2",
  }),
  row(3, {
    agent: "worker",
    decision: "deny",
    rule: "team:dev:no_heldout",
    layer: "team",
  }),
  row(4, {
    decision: "ask",
    rule: "agent:boss:no_heldout[loosens:bash_allowed/2]",
    layer: "agent",
    messageId: "m3",
    threadId: "t1",
  }),
  row(5, {
    agent: "worker",
    decision: "deny",
    rule: "no_heldout/2",
    layer: "decide_rule",
  }),
  row(6, { decision: "deny", rule: "noXheldout", layer: "agent" }),
  row(7, {
    agent: "worker",
    decision: "ask",
    rule: "no_heldout_x/1",
    layer: "team",
    term: null,
    rulesVersion: null,
  }),
];

const FILES = { "a.pl": "h1" };

const dir = mkdtempSync(join(tmpdir(), "decisions-"));
const stores: SqliteDatabase[] = [];

function sqliteReader(): DecisionReader {
  const path = join(dir, "store.db");
  const store = new SqliteDatabase(path);
  stores.push(store);
  for (const r of ROWS) {
    if (r.messageId && r.threadId) {
      store.enqueue(aMessage({ id: r.messageId, thread: r.threadId }));
    }
    store.audit({
      agent: r.agent,
      action: r.kind,
      args: {},
      decision: r.decision,
      rule: r.rule,
      facts: r.facts,
      ...(r.messageId !== null && { messageId: r.messageId }),
      ...(r.term !== null && { term: r.term }),
      ...(r.base !== null && { base: r.base }),
      ...(r.layer !== null && { layer: r.layer }),
      ...(r.rulesVersion !== null && {
        rulesVersion: r.rulesVersion,
        rulesFiles: FILES,
      }),
    });
  }
  // `audit` stamps the time of now; the cases need the seeded ones.
  const db = new Database(path);
  const stamp = db.prepare("UPDATE audit SET created_at = ? WHERE seq = ?");
  for (const r of ROWS) stamp.run(r.at, r.id);
  db.close();
  return store.decisions;
}

afterAll(() => {
  for (const store of stores) store.close();
  rmSync(dir, { recursive: true, force: true });
});

describe.each([
  ["FakeDecisionReader", new FakeDecisionReader(ROWS, { v1: FILES })],
  ["SqliteDecisionReader", sqliteReader()],
])("DecisionReader contract: %s", (_name, reader) => {
  const ids = (filter: Omit<DecisionFilter, "limit">) =>
    reader.list({ ...filter, limit: 20 }).rows.map((r) => r.id);

  it.each<[string, Omit<DecisionFilter, "limit">, number[]]>([
    ["nothing", {}, [7, 6, 5, 4, 3, 2, 1]],
    ["agent", { agent: "boss" }, [6, 4, 1]],
    ["thread", { thread: "t1" }, [4, 1]],
    ["decisions", { decisions: ["ask", "allow"] }, [7, 4, 1]],
    ["no decisions", { decisions: [] }, [7, 6, 5, 4, 3, 2, 1]],
    ["rule name, at every arity", { rule: "no_heldout" }, [5, 2]],
    ["rule with its arity", { rule: "no_heldout/2" }, [5]],
    ["layer", { layer: "team" }, [7, 3, 2]],
    ["several at once", { agent: "worker", decisions: ["deny"] }, [5, 3, 2]],
  ])("filters by %s, newest first", (_case, filter, expected) => {
    expect(ids(filter)).toEqual(expected);
  });

  it("pages by the cursor until none is left", () => {
    const pages = [undefined, 5, 2].map((before) =>
      reader.list({ ...(before !== undefined && { before }), limit: 3 }),
    );
    expect(pages.map((p) => [p.rows.map((r) => r.id), p.next])).toEqual([
      [[7, 6, 5], 5],
      [[4, 3, 2], 2],
      [[1], undefined],
    ]);
    expect(reader.list({ limit: 7 }).next).toBeUndefined();
  });

  it("finds a decision as stored, or null", () => {
    expect(reader.find(1)).toEqual(ROWS[0]);
    expect(reader.find(7)).toEqual(ROWS[6]);
    expect(reader.find(99)).toBeNull();
  });

  it("gives the files of a kept rules version, or null", () => {
    expect(reader.rulesFiles("v1")).toEqual(FILES);
    expect(reader.rulesFiles("v0")).toBeNull();
  });

  it("counts the team and agent decisions a rule changed since a time", () => {
    expect(reader.changedBy("no_heldout", day(2))).toEqual({
      worker: { deny: 2 },
      boss: { ask: 1 },
    });
    expect(reader.changedBy("no_heldout", day(3))).toEqual({
      worker: { deny: 1 },
      boss: { ask: 1 },
    });
  });
});
