// One whole sweep (docs/plan/worktree-sweep/spec.md), its last report and the
// server's hourly timer.
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Clock } from "../../ports/clock.ts";
import type { Definitions } from "../../ports/definitions.ts";
import {
  applySweep,
  type SweepEntry,
  type SweepReport,
} from "./sweep-apply.ts";
import { type Gh, ghCli } from "./sweep-facts.ts";
import type { ProcessScan } from "./sweep-in-use.ts";
import { attemptKey, planSweep, type SweepStore } from "./sweep-plan.ts";

export const SWEEP_MS = 3_600_000;

export const sweepReportPath = (dataDir: string) =>
  join(dataDir, "worktree-sweeps.jsonl");

export type SweepRunDeps = {
  store: SweepStore;
  definitions: Definitions;
  worktreesDir: string;
  /** Where the report and the kept `runs/` folders go: the database's folder. */
  dataDir: string;
  /** Defaults to the real `gh`. */
  gh?: Gh;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: nothing further is changed. */
  signal?: AbortSignal;
  /** The processes that may use a folder; the machine's when not given. */
  readProcesses?: () => Promise<ProcessScan>;
};

/** Plans, with a fetch, and applies the plan. */
export async function runSweep(deps: SweepRunDeps): Promise<SweepReport> {
  const { store, definitions, worktreesDir, dataDir, now, signal } = deps;
  const { readProcesses } = deps;
  const shared = {
    store,
    gh: deps.gh ?? ghCli(),
    ...(now && { now }),
    ...(signal && { signal }),
    ...(readProcesses && { readProcesses }),
  };
  const noPr = await noPrAttempts(dataDir);
  const plan = await planSweep({
    ...shared,
    definitions,
    worktreesDir,
    fetch: true,
    noPr,
  });
  const report = await applySweep(
    {
      ...shared,
      filesDir: join(dataDir, "worktree-files"),
      reportPath: sweepReportPath(dataDir),
    },
    plan,
  );
  await rememberNoPr(dataDir, noPr, report.entries);
  return report;
}

/** A file's text; empty when there is no file. */
const textOf = (path: string) =>
  readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });

// The failed tries have a small file of their own: the report is never
// trimmed, so no sweep reads it.
const noPrPath = (dataDir: string) => join(dataDir, "worktree-no-pr.json");

/** When each commit was last tried and got no PR, by `attemptKey`. */
export async function noPrAttempts(
  dataDir: string,
): Promise<Map<string, string>> {
  const text = await textOf(noPrPath(dataDir));
  try {
    return new Map(Object.entries(JSON.parse(text) as Record<string, string>));
  } catch {
    // None recorded yet, or a damaged file: only the order of tries is lost.
    return new Map();
  }
}

/** Adds a sweep's failed tries to those already remembered. */
async function rememberNoPr(
  dataDir: string,
  before: ReadonlyMap<string, string>,
  entries: readonly SweepEntry[],
): Promise<void> {
  const failed = entries.flatMap((e) =>
    e.noPr && e.repo !== null && e.sha !== undefined
      ? [[attemptKey(e.repo, e.folder, e.sha), e.at] as const]
      : [],
  );
  if (failed.length === 0) return;
  const path = noPrPath(dataDir);
  const all = Object.fromEntries([...before, ...failed]);
  // Renamed into place, so a killed process leaves the old file whole.
  await writeFile(`${path}.tmp`, JSON.stringify(all));
  await rename(`${path}.tmp`, path);
}

/** Every line of the report in `dataDir`. */
async function reportEntries(dataDir: string): Promise<SweepEntry[]> {
  const text = await textOf(sweepReportPath(dataDir));
  return text.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line) as SweepEntry];
    } catch {
      // The empty last line, or one a killed process left half written.
      return [];
    }
  });
}

/** The repos in which a sweep recorded in `dataDir` saved commits. */
export async function reposWithSaved(dataDir: string): Promise<string[]> {
  const entries = await reportEntries(dataDir);
  return [...new Set(entries.flatMap((e) => (e.saved ? (e.repo ?? []) : [])))];
}

/** The report lines of the last sweep recorded in `dataDir`; empty when none. */
export async function lastSweep(dataDir: string): Promise<SweepEntry[]> {
  const entries = await reportEntries(dataDir);
  const last = entries.at(-1)?.sweep;
  return entries.filter((entry) => entry.sweep === last);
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
