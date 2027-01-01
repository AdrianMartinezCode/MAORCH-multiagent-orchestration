// run_eval, get_eval_run and list_eval_runs on /mcp/external (ADR 0162 §6). An
// outside caller starts runs only when the human granted it what it already
// grants for approvals (`pnpm cli external grant <name>`, ADR 0093).

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { EVALS_EXTERNAL } from "../../../src/features/evals/adapters/in/mcp/mcp.ts";
import type { JudgeSampleCommand } from "../../../src/features/evals/commands/judge-sample/judge-sample.command.ts";
import type { StartEvalRunCommand } from "../../../src/features/evals/commands/start-eval-run/start-eval-run.command.ts";
import { EvalRunRefusedError } from "../../../src/features/evals/domain/errors/eval-run-refused.error.ts";
import type { EvalRun as RunRecord } from "../../../src/features/evals/domain/model/eval-run.ts";
import { SAMPLE_MAX_ITEMS } from "../../../src/features/evals/domain/model/judge-sample.ts";
import {
  holdoutTotals,
  type RunView,
} from "../../../src/features/evals/domain/model/run-view.ts";
import type { GetEvalRunQuery } from "../../../src/features/evals/queries/get-eval-run/get-eval-run.query.ts";
import type { ListEvalRunsQuery } from "../../../src/features/evals/queries/list-eval-runs/list-eval-runs.query.ts";
import type { FeatureDeps } from "../../../src/features/feature-deps.ts";
import { registry } from "../../../src/features/registry.ts";
import { addExternal, grantExternal } from "../../support/externals.ts";
import { approvalApi } from "../../support/tasks.ts";

let root: string;
let store: SqliteDatabase;
let started: { target: string; opts: Record<string, unknown> }[];
let sampled: Record<string, unknown>[];

const RUN: RunRecord = {
  id: "e_1",
  target: "builder",
  suite: "regression",
  kind: "regression",
  gitSha: null,
  dirty: false,
  trials: 1,
  status: "running",
  costUsd: 0,
  createdBy: "external:term",
  startedAt: "2026-12-19T10:00:00.000Z",
  endedAt: null,
  pid: null,
  host: null,
};

type EvalsFake = {
  startRun(
    target: string,
    opts: { createdBy: string; suite?: string; trials?: number },
  ): { runId: string; done: Promise<never> } | { error: string };
  getRun(id: string): RunView | null;
  listRuns(target?: string): unknown[];
  judgeSample(opts: { target?: string; since?: string }): Promise<unknown>;
};

const fake: EvalsFake = {
  startRun(target, opts) {
    started.push({ target, opts });
    return target === "nobody"
      ? { error: "no regression cases for nobody" }
      : {
          runId: "e_1",
          done: Promise.resolve({} as never),
          cancel: () => {},
        };
  },
  getRun: (id) =>
    id === "e_1"
      ? ({
          run: RUN,
          cases: [],
          policy: { n: 0 },
        } as never)
      : null,
  listRuns: (target) => (target === "other" ? [] : [RUN]),
  async judgeSample(opts) {
    sampled.push(opts);
    return {
      judged: 0,
      cached: 0,
      unknown: 0,
      costUsd: 0,
      capped: false,
      created: 0,
      limited: false,
    };
  },
};

/** The evals use cases answering from `of`, as the real ones answer the tools. */
const features = (of: EvalsFake) => ({
  evals: {
    runs: {
      startEvalRun: {
        execute: (c: StartEvalRunCommand) => {
          const made = of.startRun(c.target, {
            createdBy: c.createdBy,
            ...(c.suite !== undefined && { suite: c.suite }),
            ...(c.trials !== undefined && { trials: c.trials }),
          });
          if ("error" in made) throw new EvalRunRefusedError(made.error);
          return made;
        },
      },
      getEvalRun: {
        execute: (q: GetEvalRunQuery) => {
          const view = of.getRun(q.runId);
          return view && q.outside && view.run.suite === "holdout"
            ? holdoutTotals(view)
            : view;
        },
      },
      listEvalRuns: {
        execute: (q: ListEvalRunsQuery) => of.listRuns(q.target),
      },
    },
    judging: {
      judgeSample: {
        execute: (c: JudgeSampleCommand) =>
          of.judgeSample({
            ...(c.target !== undefined && { target: c.target }),
            ...(c.since !== undefined && { since: c.since }),
          }),
      },
    },
  },
});

const tool = (name: string) => {
  const t = EVALS_EXTERNAL.tools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};
const deps = (of: EvalsFake = fake) =>
  ({
    store,
    approvals: approvalApi({ store }),
    features: features(of),
  }) as unknown as FeatureDeps;
const call = (caller: string, name: string, args: Record<string, unknown>) =>
  tool(name).call(deps(), caller, args, "");

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "evals-external-"));
  store = new SqliteDatabase(join(root, "agents.db"));
  started = [];
  sampled = [];
});
afterEach(() => {
  store.close();
  rmSync(root, { recursive: true, force: true });
});

describe("run_eval", () => {
  it("starts a run for a granted caller and returns its id at once", async () => {
    addExternal(store.externals, "term", { canApprove: true });
    const out = await call("external:term", "run_eval", {
      target: "builder",
      suite: "capability",
      trials: 2,
    });
    expect(out).toMatchObject({ run_id: "e_1", status: "running" });
    expect(started).toEqual([
      {
        target: "builder",
        opts: { suite: "capability", trials: 2, createdBy: "external:term" },
      },
    ]);
  });

  it("refuses a caller the human did not grant, and starts nothing", async () => {
    addExternal(store.externals, "term");
    await expect(
      call("external:term", "run_eval", { target: "builder" }),
    ).rejects.toThrow(/pnpm cli external grant term/);
    await expect(
      call("human", "run_eval", { target: "builder" }),
    ).rejects.toThrow(/may not start/);
    expect(started).toEqual([]);
  });

  it("follows the grant on each call", async () => {
    addExternal(store.externals, "term", { canApprove: true });
    await call("external:term", "run_eval", { target: "builder" });
    grantExternal(store, "term", false);
    await expect(
      call("external:term", "run_eval", { target: "builder" }),
    ).rejects.toThrow(/may not start/);
    expect(started).toHaveLength(1);
  });

  it("is offered only to granted callers", () => {
    addExternal(store.externals, "term");
    addExternal(store.externals, "boss", { canApprove: true });
    const offered = (caller: string) =>
      tool("run_eval").offered?.(deps(), caller) ?? true;
    expect(offered("external:term")).toBe(false);
    expect(offered("external:boss")).toBe(true);
  });

  it("never lets an outside caller choose the budget or the held-out suite", async () => {
    addExternal(store.externals, "term", { canApprove: true });
    expect(tool("run_eval").inputSchema).toMatchObject({
      properties: { suite: { enum: ["regression", "capability"] } },
    });
    expect(
      Object.keys(tool("run_eval").inputSchema.properties as object),
    ).toEqual(["target", "suite", "trials"]);
    await expect(
      call("external:term", "run_eval", {
        target: "builder",
        suite: "holdout",
      }),
    ).rejects.toThrow(/suite/);
    await call("external:term", "run_eval", {
      target: "builder",
      budget_usd: 500,
    });
    expect(started[0]?.opts).not.toHaveProperty("budgetUsd");
  });

  it("tells why a run did not start", async () => {
    addExternal(store.externals, "term", { canApprove: true });
    await expect(
      call("external:term", "run_eval", { target: "nobody" }),
    ).rejects.toThrow("no regression cases for nobody");
    await expect(call("external:term", "run_eval", {})).rejects.toThrow(
      /target/,
    );
    await expect(
      call("external:term", "run_eval", { target: "builder", trials: "many" }),
    ).rejects.toThrow(/trials/);
  });
});

describe("judge_sample", () => {
  it("starts the sample for a granted caller and answers at once", async () => {
    addExternal(store.externals, "term", { canApprove: true });
    const out = await call("external:term", "judge_sample", {
      target: "scout",
      since: "2026-12-01",
    });
    expect(out).toMatchObject({ status: "running" });
    expect(sampled).toEqual([
      { target: "scout", since: "2026-12-01T00:00:00.000Z" },
    ]);
  });

  it("refuses a caller the human did not grant, and judges nothing", async () => {
    addExternal(store.externals, "term");
    await expect(call("external:term", "judge_sample", {})).rejects.toThrow(
      /pnpm cli external grant term/,
    );
    expect(sampled).toEqual([]);
  });

  it("is offered only to granted callers, and refuses a bad since", async () => {
    addExternal(store.externals, "term");
    addExternal(store.externals, "boss", { canApprove: true });
    const offered = (caller: string) =>
      tool("judge_sample").offered?.(deps(), caller) ?? true;
    expect(offered("external:term")).toBe(false);
    expect(offered("external:boss")).toBe(true);
    await expect(
      call("external:boss", "judge_sample", { since: "last week" }),
    ).rejects.toThrow(/since/);
  });

  it("says what one call costs at most", () => {
    expect(tool("judge_sample").description).toContain("(at most $5 a call)");
  });

  it("says how many judge tasks one call makes, and to wait before calling again", () => {
    expect(tool("judge_sample").description).toContain(
      `at most ${SAMPLE_MAX_ITEMS} new judge tasks a call. For the rest, call again once this call's verdicts have landed: a call made while one is still judging judges the same items twice.`,
    );
  });
});

describe("get_eval_run and list_eval_runs", () => {
  it("read runs for any outside caller, and are offered to all", async () => {
    addExternal(store.externals, "term");
    expect(tool("get_eval_run").offered).toBeUndefined();
    expect(tool("list_eval_runs").offered).toBeUndefined();
    expect(
      await call("external:term", "get_eval_run", { run_id: "e_1" }),
    ).toMatchObject({ run: { id: "e_1" } });
    expect(await call("external:term", "list_eval_runs", {})).toEqual({
      runs: [RUN],
    });
    expect(
      await call("external:term", "list_eval_runs", { target: "other" }),
    ).toEqual({ runs: [] });
  });

  it("gives an outside caller only the totals of a held-out run", async () => {
    const heldOut = {
      run: { ...RUN, suite: "holdout" },
      passAt1: 0.5,
      passHatK: 0.25,
      skipped: 1,
      costUsd: 0.4,
      policy: {
        n: 1,
        rate: 0.9,
        denials: [{ caseId: "secret", taskId: "t_9" }],
      },
      cases: [
        { caseId: "secret", trials: [{ taskId: "t_9", reasons: ["why"] }] },
      ],
    };
    const out = await tool("get_eval_run").call(
      deps({ ...fake, getRun: () => heldOut as never }),
      "external:term",
      { run_id: "e_1" },
      "",
    );
    expect(out).toEqual({
      run: heldOut.run,
      passAt1: 0.5,
      passHatK: 0.25,
      skipped: 1,
      costUsd: 0.4,
      policyRate: 0.9,
      heldOut: true,
    });
    expect(JSON.stringify(out)).not.toMatch(/secret|t_9|why/);
  });

  it("says a run is not there", async () => {
    await expect(
      call("external:term", "get_eval_run", { run_id: "e_nope" }),
    ).rejects.toThrow(/no run e_nope/);
    await expect(call("external:term", "get_eval_run", {})).rejects.toThrow(
      /run_id/,
    );
  });
});

describe("registration", () => {
  it("the evals feature adds its tools to /mcp/external", () => {
    for (const name of [
      "run_eval",
      "get_eval_run",
      "list_eval_runs",
      "judge_sample",
    ]) {
      expect(registry.external.get(name)?.feature).toBe("evals");
    }
  });
});
