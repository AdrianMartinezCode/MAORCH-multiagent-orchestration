// One whole sweep (docs/plan/worktree-sweep/spec.md) and the server's hourly
// timer.
import { join } from "node:path";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Clock } from "../../../core/shared/clock.ts";
import type { SweepReport } from "../../../core/worktree/domain/model/sweep-report.ts";
import { FsSweepReportRepository } from "../fs/fs-sweep-report.repository.ts";
import { applySweep } from "./sweep-apply.ts";
import { type Gh, ghCli } from "./sweep-exec.ts";
import { planSweep } from "./sweep-plan.ts";
import type { SweepPorts } from "./sweep-ports.ts";

export const SWEEP_MS = 3_600_000;

export type SweepRunDeps = SweepPorts & {
  /** Every agent's spec, read again on each call. */
  specs: () => readonly AgentSpec[];
  worktreesDir: string;
  /** Where the report and the kept `runs/` folders go: the database's folder. */
  dataDir: string;
  /** Defaults to the real `gh`. */
  gh?: Gh;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: nothing further is changed. */
  signal?: AbortSignal;
};

export const noPrAttempts = (dataDir: string) =>
  new FsSweepReportRepository(dataDir).noPrAttempts();

export const lastSweep = (dataDir: string) =>
  new FsSweepReportRepository(dataDir).lastSweep();

/** Plans, with a fetch, and applies the plan. */
export async function runSweep(deps: SweepRunDeps): Promise<SweepReport> {
  const { specs, worktreesDir, dataDir, now, signal } = deps;
  const shared = {
    listRecentTasks: deps.listRecentTasks,
    findWorktreeHold: deps.findWorktreeHold,
    findHuntOrigin: deps.findHuntOrigin,
    checkKeptAfterTimeout: deps.checkKeptAfterTimeout,
    gh: deps.gh ?? ghCli(),
    ...(now && { now }),
    ...(signal && { signal }),
  };
  const reports = new FsSweepReportRepository(dataDir);
  const noPr = await reports.noPrAttempts();
  const plan = await planSweep({
    ...shared,
    specs,
    worktreesDir,
    fetch: true,
    noPr,
  });
  const report = await applySweep(
    {
      ...shared,
      filesDir: join(dataDir, "worktree-files"),
      report: reports,
    },
    plan,
  );
  await reports.rememberNoPr(noPr, report.entries);
  return report;
}

/**
 * Sweeps now, without waiting for it, then every hour, one at a time; a failure
 * is a warning. The returned stop aborts the running sweep and resolves once it
 * has ended.
 */
export function startSweeps(deps: {
  sweep: (signal: AbortSignal) => Promise<unknown>;
  clock: Clock;
  warn: (line: string) => void;
}): () => Promise<void> {
  const stop = new AbortController();
  let running: Promise<void> | null = null;
  const tick = () => {
    if (running || stop.signal.aborted) return;
    // The async wrapper turns a sync throw into a rejection.
    running = (async () => deps.sweep(stop.signal))()
      .then(
        () => {},
        (error) => {
          if (stop.signal.aborted) return;
          const why = error instanceof Error ? error.message : String(error);
          deps.warn(`worktree sweep: ${why}`);
        },
      )
      .finally(() => {
        running = null;
      });
  };
  const cancel = deps.clock.every(SWEEP_MS, tick);
  tick();
  return async () => {
    cancel();
    stop.abort();
    await running;
  };
}
