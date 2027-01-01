// Interrupted runs (ADR 0162 §6, E3 piece 6): a run left `running` by a dead
// process on this host is marked `interrupted` when the server starts.
import { hostname } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDecisionReader } from "../../../src/adapters/out/sqlite/sqlite-decision.reader.ts";
import { liveRunsHold } from "../../../src/features/evals/adapters/in/server/recover.ts";
import { NodeRunProcessGateway } from "../../../src/features/evals/adapters/out/process/node-run-process.gateway.ts";
import { pidStartedAt } from "../../../src/features/evals/adapters/out/process/pid-started-at.ts";
import { sqliteEvalsRepository } from "../../../src/features/evals/adapters/out/sqlite/evals-repositories.ts";
import { RecoverEvalRunsCommand } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.command.ts";
import { RecoverEvalRunsUseCase } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import type { EvalRun as RunRecord } from "../../../src/features/evals/domain/model/eval-run.ts";
import type { EvalsRepository } from "../../../src/features/evals/ports/out/evals.repository.ts";
import { CountLiveRunsUseCase } from "../../../src/features/evals/queries/count-live-runs/count-live-runs.use-case.ts";

type Db = ReturnType<typeof openDatabase>;

let db: Db;
let store: EvalsRepository;
let repos: ReturnType<typeof sqliteEvalsRepository>;

beforeEach(() => {
  db = openDatabase(":memory:");
  store = sqliteEvalsRepository(db, new SqliteDecisionReader(db));
  repos = sqliteEvalsRepository(db, new SqliteDecisionReader(db));
});
afterEach(() => db.close());

const NOW = Date.parse("2026-12-19T11:00:00.000Z");
const DEAD = 111;
const LIVE = 222;

const run = (o: Partial<RunRecord>): RunRecord => ({
  id: "e_1",
  target: "builder",
  suite: "regression",
  kind: "regression",
  gitSha: "abc1234",
  dirty: false,
  trials: 1,
  status: "running",
  costUsd: 0,
  createdBy: "human",
  startedAt: "2026-12-19T10:00:00.000Z",
  endedAt: null,
  pid: null,
  host: null,
  ...o,
});

const proc = {
  pid: 999,
  host: "here",
  alive: (pid: number): boolean => pid === LIVE,
  startedAt: (_pid: number): number | null => null,
};

/** Runs `recover-eval-runs` and answers the ids it took out of `running`. */
const recover = (o: Partial<typeof proc> = {}) => {
  const running = () => repos.evalRuns.running().map((r) => r.id);
  const before = running();
  new RecoverEvalRunsUseCase(
    repos.evalRuns,
    { ...proc, ...o },
    new EvalRunRegistry(),
    { execute: () => {} },
    { now: () => NOW },
  ).execute(new RecoverEvalRunsCommand());
  const after = new Set(running());
  return before.filter((id) => !after.has(id));
};

/** When the runs of `run()` started. */
const RUN_START = Date.parse("2026-12-19T10:00:00.000Z");

describe("marking dead runs", () => {
  it("marks only a running run of this host whose pid is dead", () => {
    store.evalRuns.create(run({ id: "e_dead", pid: DEAD, host: "here" }));
    store.evalRuns.create(run({ id: "e_live", pid: LIVE, host: "here" }));
    store.evalRuns.create(run({ id: "e_other", pid: DEAD, host: "elsewhere" }));
    store.evalRuns.create(run({ id: "e_old" }));
    expect(recover()).toEqual(["e_dead"]);
    expect(store.evalRuns.get("e_dead")).toMatchObject({
      status: "interrupted",
      endedAt: new Date(NOW).toISOString(),
    });
    for (const id of ["e_live", "e_other", "e_old"]) {
      expect(store.evalRuns.get(id)).toMatchObject({
        status: "running",
        endedAt: null,
      });
    }
  });

  it("leaves a finished run alone, even with a dead pid", () => {
    store.evalRuns.create(
      run({
        id: "e_done",
        pid: DEAD,
        host: "here",
        status: "completed",
        endedAt: "2026-12-19T10:30:00.000Z",
      }),
    );
    expect(recover()).toEqual([]);
    expect(store.evalRuns.get("e_done")?.status).toBe("completed");
  });

  it("marks a run with this process's own pid, though it is alive", () => {
    store.evalRuns.create(run({ id: "e_self", pid: proc.pid, host: "here" }));
    expect(recover({ alive: () => true })).toEqual(["e_self"]);
  });

  it("marks a run whose live pid started over a minute after it (pid reused)", () => {
    store.evalRuns.create(run({ id: "e_reused", pid: LIVE, host: "here" }));
    expect(recover({ startedAt: () => RUN_START + 61_000 })).toEqual([
      "e_reused",
    ]);
  });

  it.each([
    ["before the run", RUN_START - 3_600_000],
    ["less than a minute after the run", RUN_START + 59_000],
    ["at an unknown time", null],
  ])("leaves a run whose live pid started %s", (_, started) => {
    store.evalRuns.create(run({ id: "e_live", pid: LIVE, host: "here" }));
    expect(recover({ startedAt: () => started })).toEqual([]);
    expect(store.evalRuns.get("e_live")?.status).toBe("running");
  });

  it("is a no-op the second time", () => {
    store.evalRuns.create(run({ id: "e_dead", pid: DEAD, host: "here" }));
    expect(recover()).toEqual(["e_dead"]);
    expect(recover()).toEqual([]);
  });
});

describe("pidStartedAt", () => {
  it.skipIf(process.platform !== "linux")(
    "is when this process started, within 5 s",
    () => {
      const started = pidStartedAt(process.pid) as number;
      const expected = Date.now() - process.uptime() * 1000;
      expect(Math.abs(started - expected)).toBeLessThan(5_000);
    },
  );

  it("is null for a pid that does not exist", () => {
    expect(pidStartedAt(2 ** 30)).toBeNull();
  });
});

describe("liveRunsHold", () => {
  const here = { pid: process.pid, host: hostname() };
  const hold = () =>
    liveRunsHold(
      new CountLiveRunsUseCase(repos.evalRuns, new NodeRunProcessGateway()),
    );

  it("counts only the running runs of this process on this host", () => {
    store.evalRuns.create(run({ id: "e_mine", ...here }));
    store.evalRuns.create(run({ id: "e_pid", ...here, pid: process.pid + 1 }));
    store.evalRuns.create(
      run({ id: "e_host", ...here, host: `${hostname()}-elsewhere` }),
    );
    store.evalRuns.create(
      run({
        id: "e_done",
        ...here,
        status: "completed",
        endedAt: "2026-12-19T10:30:00.000Z",
      }),
    );
    expect(hold()).toBe("1 eval run(s) in progress");
  });

  it("is null when this process has no running run", () => {
    store.evalRuns.create(run({ id: "e_pid", ...here, pid: process.pid + 1 }));
    store.evalRuns.create(run({ id: "e_old" }));
    expect(hold()).toBeNull();
  });
});
