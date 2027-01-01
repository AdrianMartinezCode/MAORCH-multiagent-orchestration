// The use cases every surface shares for runs (ADR 0162): a start returns the run
// id at once, get-eval-run gives the grid, list-eval-runs the rows. Fake ports, a
// real store.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import type { EvalCase } from "../../../src/features/evals/domain/model/case.ts";
import { GetEvalRunQuery } from "../../../src/features/evals/queries/get-eval-run/get-eval-run.query.ts";
import { GetEvalRunUseCase } from "../../../src/features/evals/queries/get-eval-run/get-eval-run.use-case.ts";
import { ListEvalRunsQuery } from "../../../src/features/evals/queries/list-eval-runs/list-eval-runs.query.ts";
import { ListEvalRunsUseCase } from "../../../src/features/evals/queries/list-eval-runs/list-eval-runs.use-case.ts";
import { type RunnerDeps, startRun } from "../../support/eval-runner.ts";

let store: SqliteDatabase;
let service: ReturnType<typeof makeService>;
let release: () => void;
let ids = 0;

const aCase = (target: string, id: string, trials = 2): EvalCase => ({
  target,
  id,
  file: `agents/${target}/evals/regression/${id}.md`,
  suite: "regression",
  heldout: false,
  trials,
  workspace: { kind: "fixture", name: "small-ts" },
  checks: [{ dim: "success", kind: "state", state: "completed" }],
  judge: [],
  input: "Do it.",
});

/** Starts and reads runs of the real store, the fakes doing the rest. */
function makeService(fakes: Omit<RunnerDeps, "store">) {
  const deps: RunnerDeps = {
    ...fakes,
    store: {
      createRun: (run) => store.evalRuns.create(run),
      finishRun: (id, end) => store.evalRuns.finish(id, end),
      addResult: (r) => store.evalRuns.addResult(r),
      taskCounts: (id, tree) => store.evalTasks.counts(id, tree),
      cachedVerdict: (...key) => store.judgedItems.cachedVerdict(...key),
    },
  };
  const get = new GetEvalRunUseCase(
    store.evalRuns,
    store.evalLabels,
    store.judgedItems,
  );
  const list = new ListEvalRunsUseCase(store.evalRuns);
  return {
    startRun: (
      target: string,
      opts: Omit<Parameters<typeof startRun>[1], "target">,
    ) => startRun(deps, { target, ...opts }),
    getRun: (id: string) => get.execute(new GetEvalRunQuery(id)),
    listRuns: (target?: string) => list.execute(new ListEvalRunsQuery(target)),
  };
}

beforeEach(() => {
  store = new SqliteDatabase(":memory:");
  ids = 0;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  service = makeService({
    clock: { now: () => Date.parse("2026-12-19T10:00:00.000Z") },
    ids: { shortId: () => `id${ids++}` },
    git: {
      version: () => ({ sha: "abc1234", dirty: false }),
      changedFiles: async () => [],
    },
    workspaces: {
      create: async (r) => ({
        path: `/ws/${r.runId}/${r.caseId}`,
        baseSha: "b",
      }),
      cleanup: async () => {},
    },
    tasks: {
      create: async () => ({ id: `t_${ids++}` }),
      waitFinal: async () => {
        await gate;
        return { state: "completed", result: "done", costUsd: 0.1 };
      },
      cancel: async () => {},
      workdir: () => null,
    },
    commands: { run: async () => ({ allowed: true, exitCode: 0, output: "" }) },
    cases: () => [aCase("builder", "one"), aCase("reviewer", "two", 1)],
  });
});
afterEach(() => store.close());

describe("runs over the store", () => {
  it("startRun returns the run id at once and getRun follows the run", async () => {
    const started = service.startRun("builder", { createdBy: "human" });
    if ("error" in started) throw new Error(started.error);
    expect(started.runId).toMatch(/^e_/);
    expect(service.getRun(started.runId)?.run.status).toBe("running");
    release();
    await started.done;
    const view = service.getRun(started.runId);
    expect(view?.run.status).toBe("completed");
    expect(view && "cases" in view ? view.cases[0] : null).toMatchObject({
      caseId: "one",
      n: 2,
      c: 2,
    });
    expect(view?.passAt1).toBe(1);
  });

  it("listRuns gives the runs, of one target when named", async () => {
    release();
    const a = service.startRun("builder", { createdBy: "human" });
    const b = service.startRun("reviewer", { createdBy: "human" });
    if ("error" in a || "error" in b) throw new Error("no start");
    await Promise.all([a.done, b.done]);
    expect(
      service
        .listRuns()
        .map((r) => r.target)
        .sort(),
    ).toEqual(["builder", "reviewer"]);
    expect(service.listRuns("reviewer").map((r) => r.id)).toEqual([b.runId]);
  });

  it("a run with a ref reads its cases from the ref and the store keeps the ref, the commit and the tree", async () => {
    release();
    const withRef = makeService({
      clock: { now: () => Date.parse("2026-12-19T10:00:00.000Z") },
      ids: { shortId: () => `ref${ids++}` },
      git: {
        version: () => ({ sha: "abc1234", dirty: false }),
        changedFiles: async () => [],
      },
      workspaces: {
        create: async (r) => ({ path: `/ws/${r.runId}`, baseSha: "b" }),
        cleanup: async () => {},
      },
      tasks: {
        create: async () => ({ id: `t_${ids++}` }),
        waitFinal: async () => ({ state: "completed", result: "", costUsd: 0 }),
        cancel: async () => {},
        workdir: () => null,
      },
      commands: {
        run: async () => ({ allowed: true, exitCode: 0, output: "" }),
      },
      cases: () => [],
      casesAt: () => ({
        cases: [aCase("builder", "on-branch", 1)],
        sha: "branchsha",
        tree: "branchtree",
      }),
    });
    const started = withRef.startRun("builder", {
      createdBy: "eval-lead",
      ref: "agent/designer",
    });
    if ("error" in started) throw new Error(started.error);
    await started.done;
    expect(withRef.getRun(started.runId)?.run).toMatchObject({
      ref: "agent/designer",
      gitSha: "branchsha",
      tree: "branchtree",
    });
  });

  it("getRun is null for an unknown run", () => {
    expect(service.getRun("e_nope")).toBeNull();
  });

  it("refuses a target without cases, and options that make no sense", () => {
    expect(service.startRun("nobody", { createdBy: "human" })).toEqual({
      error: "no regression cases for nobody",
    });
    for (const bad of [
      { trials: 0 },
      { trials: 2.5 },
      { trials: 51 },
      { budgetUsd: 0 },
      { budgetUsd: -1 },
      { budgetUsd: Number.NaN },
      { suite: "everything" as never },
    ]) {
      const out = service.startRun("builder", { createdBy: "human", ...bad });
      expect(out, JSON.stringify(bad)).toHaveProperty("error");
    }
    expect(service.listRuns()).toEqual([]);
  });
});
