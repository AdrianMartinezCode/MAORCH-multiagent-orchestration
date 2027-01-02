import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../src/adapters/out/sqlite/sqlite-database.ts";
import { systemIds } from "../src/adapters/out/system/ids.ts";
import { instanceMetrics } from "../src/core/turn/domain/model/instance-metrics.ts";
import type { TurnMetrics } from "../src/core/turn/domain/model/turn-metrics.ts";
import { systemClock } from "./clock.ts";
import { prolog } from "./prolog.ts";
import { createApp } from "./support/app.ts";
import { enqueue } from "./support/messages.ts";

const m = (over: Partial<TurnMetrics> = {}): TurnMetrics => ({
  inputTokens: 10,
  cachedTokens: 100,
  outputTokens: 5,
  durationMs: 1000,
  ...over,
});

describe("instanceMetrics (ADR 0057)", () => {
  it("sums each agent's turns, keeps the peak memory and the last turn's context", () => {
    const rows = instanceMetrics([
      {
        agent: "coder",
        at: "1",
        metrics: m({
          costUsd: 0.1,
          cpuSeconds: 1,
          peakRssBytes: 300,
          contextTokens: 50,
        }),
      },
      { agent: "planner", at: "2", metrics: m() },
      { agent: "coder", at: "3" }, // an old turn without metrics
      {
        agent: "coder",
        at: "4",
        metrics: m({
          costUsd: 0.2,
          cpuSeconds: 2,
          peakRssBytes: 200,
          contextTokens: 80,
        }),
      },
    ]);
    expect(rows.map((r) => r.agent)).toEqual(["coder", "planner"]);
    expect(rows[0]).toMatchObject({
      turns: 3,
      measured: 2,
      inputTokens: 20,
      cachedTokens: 200,
      outputTokens: 10,
      durationMs: 2000,
      cpuSeconds: 3,
      peakRssBytes: 300,
      last: { contextTokens: 80 },
      lastAt: "4",
    });
    expect(rows[0]?.costUsd).toBeCloseTo(0.3);
    expect(rows[1]).not.toHaveProperty("costUsd");
    expect(rows[1]).not.toHaveProperty("cpuSeconds");
  });
});

describe("GET /api/threads/:id/metrics", () => {
  let root: string;
  let store: SqliteDatabase;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "imetrics-"));
    store = new SqliteDatabase(join(root, "agents.db"));
  });
  afterEach(() => {
    store.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("returns totals per agent of that thread only, and 404 for an unknown thread", async () => {
    const turn = (thread: string, to: string, metrics: TurnMetrics) => {
      const msg = enqueue(store, {
        thread,
        from: "human",
        to,
        kind: "tell",
        body: "x",
        hops: 0,
      });
      store.turns.save(
        {
          messageId: msg.id,
          agent: to,
          outputText: "",
          toolCalls: [],
          metrics,
        },
        [],
      );
    };
    turn("t1", "coder", m({ costUsd: 0.5 }));
    turn("t1", "coder", m());
    turn("t2", "coder", m({ inputTokens: 999 }));
    const app = createApp({
      ids: systemIds,
      clock: systemClock,
      store,
      agentsDir: root,
      token: "t",
      port: 7777,
      ...prolog(root),
    });
    const get = (path: string) =>
      app.request(`http://127.0.0.1:7777${path}`, {
        headers: { authorization: "Bearer t" },
      });
    const res = await get("/api/threads/t1/metrics");
    expect(await res.json()).toMatchObject([
      { agent: "coder", turns: 2, inputTokens: 20, costUsd: 0.5 },
    ]);
    expect((await get("/api/threads/nope/metrics")).status).toBe(404);
  });
});
