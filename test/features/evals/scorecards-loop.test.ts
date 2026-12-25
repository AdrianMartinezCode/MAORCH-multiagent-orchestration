// GET /api/evals/scorecards leaves the event loop free between short reads and
// shares one computation between identical requests (ADR 0188).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../../src/adapters/http/app.ts";
import { openDatabase } from "../../../src/adapters/sqlite/schema.ts";
import { SqliteStore } from "../../../src/adapters/sqlite/sqlite-store.ts";
import { systemIds } from "../../../src/adapters/system/ids.ts";
import type { ScorecardsView } from "../../../src/contract/evals.ts";
import {
  FACTS_SLICE,
  nextSlice,
} from "../../../src/features/evals/adapters/sqlite.ts";
import { sharedRuns } from "../../../src/features/evals/app/shared-runs.ts";
import { systemClock } from "../../clock.ts";
import { prolog } from "../../prolog.ts";

const agentsDir = resolve("agents");
const TASKS = FACTS_SLICE * 2 + 3;

let root: string;
let store: SqliteStore;
let db: ReturnType<typeof openDatabase>;
let app: Hono;

function task(id: string, minute: number, parent: string | null = null) {
  const at = new Date(Date.UTC(2026, 11, 7, 10, minute)).toISOString();
  db.prepare(
    `INSERT INTO tasks (id, agent, requested_by, parent_task_id, thread, input,
                        state, team, cost_usd, created_at, updated_at)
     VALUES (?, ?, 'human', ?, ?, 'do it', 'completed', 'dev', 1, ?, ?)`,
  ).run(id, parent ? "reviewer" : "builder", parent, `th_${id}`, at, at);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "evals-loop-"));
  store = new SqliteStore(join(root, "agents.db"));
  db = openDatabase(join(root, "agents.db"));
  // Newest first, so the order has to come from the query.
  for (let i = TASKS; i > 0; i--) {
    task(`b${i}`, i);
    if (i % 3 === 0) task(`r${i}`, i + 1, `b${i}`);
  }
  app = createApp({
    ids: systemIds,
    clock: systemClock,
    store,
    agentsDir,
    token: "t",
    port: 7777,
    ...prolog(agentsDir),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
  store.close();
  rmSync(root, { recursive: true, force: true });
});

const get = async (query = "") => {
  const res = await app.request(
    `http://127.0.0.1:7777/api/evals/scorecards${query}`,
    { headers: { authorization: "Bearer t" } },
  );
  expect(res.status).toBe(200);
  return (await res.json()) as ScorecardsView;
};
const builderTasks = (v: ScorecardsView) =>
  v.scorecards.find((c) => c.target === "builder")?.total.tasks;

describe("scorecardFactSlices", () => {
  it.each([
    { kind: "agent", id: "builder" },
    { kind: "agent", id: "reviewer" },
    { kind: "team", id: "dev" },
    { kind: "agent", id: "nobody" },
  ] as const)("gives the facts of $kind $id in short slices", (scope) => {
    for (const since of [undefined, "2026-12-07T10:20:00.000Z"]) {
      const slices = [...store.evals.scorecardFactSlices(scope, since)];
      expect(slices.flat()).toEqual(store.evals.scorecardFacts(scope, since));
      for (const s of slices) expect(s.length).toBeLessThanOrEqual(FACTS_SLICE);
    }
  });
});

describe("nextSlice", () => {
  it("halves after a slow read, doubles after a fast one, within bounds", () => {
    expect(nextSlice(20, 90)).toBe(10);
    expect(nextSlice(20, 30)).toBe(20);
    expect(nextSlice(20, 5)).toBe(40);
    expect(nextSlice(FACTS_SLICE, 5)).toBe(FACTS_SLICE);
    expect(nextSlice(1, 500)).toBe(1);
  });
});

describe("GET /api/evals/scorecards and the event loop", () => {
  it("reads at most one slice of facts per turn of the loop", async () => {
    let turn = 0;
    let running = true;
    const count = () => {
      turn++;
      if (running) setImmediate(count);
    };
    setImmediate(count);
    const reads: number[] = [];
    const original = store.evals.scorecardFacts.bind(store.evals);
    vi.spyOn(store.evals, "scorecardFacts").mockImplementation((...args) => {
      reads.push(turn);
      return original(...args);
    });
    const view = await get();
    running = false;
    expect(builderTasks(view)).toBe(TASKS);
    expect(reads.length).toBeGreaterThan(3);
    expect(new Set(reads).size).toBe(reads.length);
  });

  it("computes once for identical requests sent together", async () => {
    const read = vi.spyOn(store.evals, "judgedItems");
    const views = await Promise.all([1, 2, 3, 4, 5].map(() => get()));
    expect(read).toHaveBeenCalledTimes(1);
    for (const v of views) expect(v).toEqual(views[0]);
    // Nothing is kept: the next request reads again.
    await get();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("shows a task that finished while another request was reading", async () => {
    let late: Promise<ScorecardsView> | undefined;
    const original = store.evals.sampledGrades.bind(store.evals);
    vi.spyOn(store.evals, "sampledGrades").mockImplementation((...args) => {
      if (!late && args[0].id === "builder") {
        task("late", 59);
        late = get();
      }
      return original(...args);
    });
    expect(builderTasks(await get())).toBe(TASKS);
    expect(builderTasks((await late) as ScorecardsView)).toBe(TASKS + 1);
  });
});

describe("sharedRuns", () => {
  const gate = () => {
    let open = () => {};
    const wait = new Promise<void>((r) => {
      open = r;
    });
    return { open, wait };
  };

  it("lets every request that came during a read share the one after it", async () => {
    const shared = sharedRuns<number>();
    const first = gate();
    const reading = gate();
    let runs = 0;
    const run = async (begin: () => void) => {
      begin();
      const n = ++runs;
      if (n === 1) {
        reading.open();
        await first.wait;
      }
      return n;
    };
    const a = shared("k", run);
    await reading.wait;
    const later = [shared("k", run), shared("k", run), shared("k", run)];
    const other = await shared("other", run);
    expect(other).toBe(2);
    first.open();
    expect(await a).toBe(1);
    expect(await Promise.all(later)).toEqual([3, 3, 3]);
  });

  it("gives a failure to those who shared it and runs the next one", async () => {
    const shared = sharedRuns<number>();
    const fail = async (): Promise<number> => {
      throw new Error("no");
    };
    const both = [shared("k", fail), shared("k", fail)];
    const settled = await Promise.allSettled(both);
    expect(settled.map((s) => s.status)).toEqual(["rejected", "rejected"]);
    expect(await shared("k", async () => 7)).toBe(7);
  });
});
