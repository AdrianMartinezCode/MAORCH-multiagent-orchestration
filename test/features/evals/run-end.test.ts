// A run's end reaches its starter (ADR 0168 §3): the message text, and the
// start of a run over a real store posting it in the starter's task thread.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { SqliteDatabase } from "../../../src/adapters/out/sqlite/sqlite-database.ts";
import { applyChanges, taskPorts } from "../../support/tasks.ts";
// First: the adapters import core modules that import the feature list.
import "../../../src/features/evals/index.ts";
import { RunningTurnRegistry } from "../../../src/core/engine/running-turn.registry.ts";
import { SettleTaskRunCommand } from "../../../src/core/task/commands/settle-task-run/settle-task-run.command.ts";
import { StartTaskRunCommand } from "../../../src/core/task/commands/start-task-run/start-task-run.command.ts";
import { RecoverEvalRunsCommand } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.command.ts";
import { RecoverEvalRunsUseCase } from "../../../src/features/evals/commands/recover-eval-runs/recover-eval-runs.use-case.ts";
import { EvalRunRegistry } from "../../../src/features/evals/commands/start-eval-run/eval-run.registry.ts";
import {
  type RunReport,
  runEndMessage,
} from "../../../src/features/evals/domain/model/run-end.ts";
import { summarizeRun } from "../../../src/features/evals/domain/model/run-summary.ts";
import type { TrialOutcome } from "../../../src/features/evals/ports/in/run-trial.port.ts";
import { watchdogProcess } from "../../../src/main/engine.module.ts";
import { systemClock } from "../../clock.ts";
import { evalRunStarter } from "../../support/eval-runs.ts";

const report = (o: Partial<RunReport> = {}): RunReport => ({
  runId: "e_1",
  status: "completed",
  summary: summarizeRun(
    [
      { caseId: "a", trial: 1, verdict: "pass", skipped: false, costUsd: 0.5 },
      { caseId: "a", trial: 2, verdict: "fail", skipped: false, costUsd: 0.5 },
    ],
    { a: 2 },
  ),
  kept: [{ caseId: "secret-case", trial: 2, path: "/ws/secret-case-2" }],
  costUsd: 1.234,
  ...o,
});

describe("runEndMessage", () => {
  it("names the run, how it ended and its totals, and where to read more", () => {
    expect(
      runEndMessage(report(), { target: "builder", suite: "regression" }),
    ).toBe(
      "Eval run e_1 of builder (regression) completed. pass@1 50%, pass^k 0%, skipped 0, cost $1.23. Read it with get_eval_run e_1.",
    );
  });

  it("says canceled for a canceled run", () => {
    expect(
      runEndMessage(report({ status: "canceled" }), {
        target: "builder",
        suite: "capability",
      }),
    ).toContain("(capability) canceled.");
  });

  it("gives the error of a run that failed", () => {
    const text = runEndMessage(
      report({ status: "error", error: "disk full" }),
      {
        target: "builder",
        suite: "regression",
      },
    );
    expect(text).toContain("error.");
    expect(text).toContain("Error: disk full.");
  });

  it("holds totals only for a held-out run: no case, no path, no error text", () => {
    const text = runEndMessage(
      report({
        status: "error",
        error: "case secret-case: /ws/secret-case-2 broke",
      }),
      { target: "builder", suite: "holdout" },
    );
    expect(text).not.toContain("secret-case");
    expect(text).not.toContain("/ws/");
    expect(text).toContain("(holdout) error.");
    expect(text).toContain("cost $1.23");
  });
});

describe("the run starter's end message", () => {
  const tmp = mkdtempSync(join(tmpdir(), "evals-run-end-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  const world = () => {
    const store = new SqliteDatabase(join(tmp, `${Math.random()}.db`));
    store.transaction(() =>
      applyChanges(store, [
        {
          op: "create",
          id: "t_lead",
          agent: "eval-lead",
          input: "review builder",
          requestedBy: "human",
        },
      ]),
    );
    const published: unknown[] = [];
    const events = { publish: (e: unknown) => void published.push(e) };
    return { store, events: published, publisher: events };
  };
  const passed: TrialOutcome = { verdict: "pass", costUsd: 0.5 };
  /** A trial the test ends when it wants. */
  const held = () => {
    let finish: () => void = () => {};
    const trial = new Promise<TrialOutcome>((r) => (finish = () => r(passed)));
    return { trial, finish };
  };
  const starter = (
    w: ReturnType<typeof world>,
    opts: Parameters<typeof evalRunStarter>[2],
  ) => evalRunStarter(w.store, w.publisher, opts);
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const sent = (store: SqliteDatabase) =>
    store.threadMessages("task:t_lead").filter((m) => m.from === "evals:e_1");

  it("posts the run's end in the starter's task thread, to the starter", async () => {
    const w = world();
    const run = starter(w, { trial: Promise.resolve(passed) });
    expect(run.start("eval-lead", "task:t_lead")).toMatchObject({
      runId: "e_1",
    });
    await settle();
    const [message, ...more] = sent(w.store);
    expect(more).toEqual([]);
    expect(message).toMatchObject({
      to: "eval-lead",
      kind: "reply",
      thread: "task:t_lead",
    });
    expect(message?.body).toContain(
      "Eval run e_1 of builder (regression) completed",
    );
    expect(w.events).toHaveLength(1);
    expect(run.registry.get("e_1")).toBeNull();
    w.store.close();
  });

  it("keeps the run live until it ends, so cancel_eval_run can stop it", async () => {
    const w = world();
    const { trial, finish } = held();
    const run = starter(w, { trial });
    run.start("eval-lead", "task:t_lead");
    expect(run.registry.get("e_1")).not.toBeNull();
    expect(sent(w.store)).toEqual([]);
    run.registry.cancel("e_1");
    finish();
    await settle();
    expect(run.registry.get("e_1")).toBeNull();
    expect(sent(w.store)[0]?.body).toContain("canceled");
    w.store.close();
  });

  /** Runs the lead's first turn: it starts a run, says so and ends. */
  const leadTurn = (
    w: ReturnType<typeof world>,
    run: ReturnType<typeof starter>,
  ) => {
    const message = w.store.claimNext("eval-lead");
    if (!message) throw new Error("nothing to claim");
    taskPorts(w.store).startTaskRun.execute(new StartTaskRunCommand(message));
    run.start("eval-lead", message.thread);
    w.store.transaction(() => {
      w.store.complete(message.id);
      taskPorts(w.store).settleTaskRun.execute(
        new SettleTaskRunCommand(message, "eval-lead", "Run e_1 started."),
      );
    });
  };
  const state = (w: ReturnType<typeof world>) =>
    w.store.tasks.get("t_lead")?.state;

  it.each([
    ["completed", "completed"],
    ["canceled", "canceled"],
    ["error", "error"],
  ] as const)(
    "holds the starter's task open until its run ends %s, then wakes it",
    async (status, word) => {
      const w = world();
      let finish: () => void = () => {};
      const trial = new Promise<TrialOutcome>((resolve, reject) => {
        finish = () =>
          status === "error" ? reject(new Error("boom")) : resolve(passed);
      });
      const run = starter(w, { trial });
      leadTurn(w, run);
      expect(state(w)).toBe("working");
      // Nothing is queued or claimed, so the watchdog has nothing to fail.
      expect(
        watchdogProcess({
          store: w.store,
          tasks: taskPorts(w.store),
          cancels: new RunningTurnRegistry(systemClock),
          stallMs: 1,
          parallel: 1,
          clock: systemClock,
        }).check(Date.now() + 3_600_000),
      ).toEqual([]);
      if (status === "canceled") run.registry.cancel("e_1");
      finish();
      await settle();
      expect(sent(w.store)).toHaveLength(1);
      expect(sent(w.store)[0]?.body).toContain(`(regression) ${word}.`);
      // The turn that reads it ends the task: nothing holds it any more.
      const woken = w.store.claimNext("eval-lead");
      if (!woken) throw new Error("the lead was not woken");
      w.store.complete(woken.id);
      taskPorts(w.store).settleTaskRun.execute(
        new SettleTaskRunCommand(woken, "eval-lead", "Report."),
      );
      expect(w.store.tasks.get("t_lead")).toMatchObject({
        state: "completed",
        result: "Report.",
      });
      w.store.close();
    },
  );

  it("wakes the starter also when the run's end rejects", async () => {
    const w = world();
    const trial = Promise.resolve(passed);
    leadTurn(w, starter(w, { trial, finishFails: true }));
    expect(state(w)).toBe("working");
    await settle();
    expect(sent(w.store)[0]?.body).toContain("Eval run e_1 of builder");
    w.store.close();
  });

  it("leaves a task canceled while its run goes on canceled, and tells it nothing", async () => {
    const w = world();
    const { trial, finish } = held();
    leadTurn(w, starter(w, { trial }));
    w.store.transaction(() =>
      applyChanges(w.store, [{ op: "cancel", taskId: "t_lead", by: "human" }]),
    );
    finish();
    await settle();
    expect(state(w)).toBe("canceled");
    expect(sent(w.store)).toEqual([]);
    w.store.close();
  });

  // F3: the dead server's pid may be in use again, so it is not asked.
  it("wakes the starter at the next start when the server died during the run", async () => {
    const w = world();
    const run = starter(w, { trial: new Promise<TrialOutcome>(() => {}) });
    leadTurn(w, run);
    // The next server holds no run yet.
    const recover = new RecoverEvalRunsUseCase(
      w.store.evalRuns,
      {
        pid: process.pid,
        host: "here",
        alive: () => true,
        startedAt: () => null,
      },
      new EvalRunRegistry(),
      run.tellRunEnd,
      systemClock,
    );
    recover.execute(new RecoverEvalRunsCommand());
    recover.execute(new RecoverEvalRunsCommand());
    expect(w.store.evalRuns.get("e_1")?.status).toBe("interrupted");
    expect(sent(w.store)).toHaveLength(1);
    expect(sent(w.store)[0]?.body).toContain("(regression) interrupted.");
    expect(w.store.evalRuns.waits()).toEqual([]);
    w.store.close();
  });

  it("wakes the agent in its own thread when no task started the run", async () => {
    const w = world();
    starter(w, { trial: Promise.resolve(passed) }).start(
      "eval-lead",
      "t-schedule",
    );
    await settle();
    expect(w.store.threadMessages("t-schedule")).toMatchObject([
      { from: "evals:e_1", to: "eval-lead", status: "queued" },
    ]);
    expect(w.events).toHaveLength(1);
    w.store.close();
  });

  it("posts nothing when the starter has no thread", async () => {
    const w = world();
    starter(w, { trial: Promise.resolve(passed) }).start("human");
    await settle();
    expect(w.events).toEqual([]);
    w.store.close();
  });

  it("posts nothing to a task that is already over", async () => {
    const w = world();
    w.store.transaction(() =>
      applyChanges(w.store, [{ op: "cancel", taskId: "t_lead", by: "human" }]),
    );
    starter(w, { trial: Promise.resolve(passed) }).start(
      "eval-lead",
      "task:t_lead",
    );
    await settle();
    expect(sent(w.store)).toEqual([]);
    w.store.close();
  });

  it("does not throw when the run's end rejects", async () => {
    const w = world();
    const run = starter(w, {
      trial: Promise.resolve(passed),
      finishFails: true,
    });
    run.start("eval-lead", "task:t_lead");
    await settle();
    expect(run.registry.get("e_1")).toBeNull();
    w.store.close();
  });
});
