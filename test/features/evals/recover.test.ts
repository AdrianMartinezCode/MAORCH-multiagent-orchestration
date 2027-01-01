// Interrupted runs (ADR 0162 §6, E3 piece 6): a run left `running` by a dead
// process on this host is marked `interrupted` when the server starts.
import { hostname } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../../src/adapters/out/sqlite/schema.ts";
import { SqliteDecisionReader } from "../../../src/adapters/out/sqlite/sqlite-decision.reader.ts";
import { liveRunsHold } from "../../../src/features/evals/adapters/in/server/recover.ts";
import { NodeRunProcessGateway } from "../../../src/features/evals/adapters/out/process/node-run-process.gateway.ts";
import {
  SqliteEvals,
  sqliteEvalsRepository,
} from "../../../src/features/evals/adapters/out/sqlite/sqlite.ts";
import { RecoverEvalRunsCommand } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.command.ts";
import { RecoverEvalRunsUseCase } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import type { RunRecord } from "../../../src/features/evals/ports/store.ts";
import { CountLiveRunsUseCase } from "../../../src/features/evals/queries/count-live-runs/count-live-runs.use-case.ts";

type Db = ReturnType<typeof openDatabase>;

let db: Db;
let store: SqliteEvals;
let repos: ReturnType<typeof sqliteEvalsRepository>;

beforeEach(() => {
  db = openDatabase(":memory:");
  store = new SqliteEvals(db, new SqliteDecisionReader(db));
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
  alive: (pid: number) => pid === LIVE,
};

/** Runs `recover-eval-runs` and answers the ids it took out of `running`. */
const recover = () => {
  const running = () => repos.evalRuns.running().map((r) => r.id);
  const before = running();
  new RecoverEvalRunsUseCase(
    repos.evalRuns,
    proc,
    new EvalRunRegistry(),
    { execute: () => {} },
    { now: () => NOW },
  ).execute(new RecoverEvalRunsCommand());
  const after = new Set(running());
  return before.filter((id) => !after.has(id));
};

describe("marking dead runs", () => {
  it("marks only a running run of this host whose pid is dead", () => {
    store.createRun(run({ id: "e_dead", pid: DEAD, host: "here" }));
    store.createRun(run({ id: "e_live", pid: LIVE, host: "here" }));
    store.createRun(run({ id: "e_other", pid: DEAD, host: "elsewhere" }));
    store.createRun(run({ id: "e_old" }));
    expect(recover()).toEqual(["e_dead"]);
    expect(store.getRun("e_dead")).toMatchObject({
      status: "interrupted",
      endedAt: new Date(NOW).toISOString(),
    });
    for (const id of ["e_live", "e_other", "e_old"]) {
      expect(store.getRun(id)).toMatchObject({
        status: "running",
        endedAt: null,
      });
    }
  });

  it("leaves a finished run alone, even with a dead pid", () => {
    store.createRun(
      run({
        id: "e_done",
        pid: DEAD,
        host: "here",
        status: "completed",
        endedAt: "2026-12-19T10:30:00.000Z",
      }),
    );
    expect(recover()).toEqual([]);
    expect(store.getRun("e_done")?.status).toBe("completed");
  });

  it("is a no-op the second time", () => {
    store.createRun(run({ id: "e_dead", pid: DEAD, host: "here" }));
    expect(recover()).toEqual(["e_dead"]);
    expect(recover()).toEqual([]);
  });
});

describe("liveRunsHold", () => {
  const here = { pid: process.pid, host: hostname() };
  const hold = () =>
    liveRunsHold(
      new CountLiveRunsUseCase(repos.evalRuns, new NodeRunProcessGateway()),
    );

  it("counts only the running runs of this process on this host", () => {
    store.createRun(run({ id: "e_mine", ...here }));
    store.createRun(run({ id: "e_pid", ...here, pid: process.pid + 1 }));
    store.createRun(
      run({ id: "e_host", ...here, host: `${hostname()}-elsewhere` }),
    );
    store.createRun(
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
    store.createRun(run({ id: "e_pid", ...here, pid: process.pid + 1 }));
    store.createRun(run({ id: "e_old" }));
    expect(hold()).toBeNull();
  });
});
