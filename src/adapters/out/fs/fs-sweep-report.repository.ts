// The sweep's two files in the database's folder: the report, one JSON line per
// thing done, and the tries that got no pull request.
import {
  appendFile,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { attemptKey } from "../../../core/worktree/domain/model/sweep-plan.ts";
import type { SweepEntry } from "../../../core/worktree/domain/model/sweep-report.ts";
import type { SweepReportRepository } from "../../../core/worktree/ports/out/sweep-report.repository.ts";

export const sweepReportPath = (dataDir: string) =>
  join(dataDir, "worktree-sweeps.jsonl");

/** A file's text; empty when there is no file. */
const textOf = (path: string) =>
  readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });

// The failed tries have a small file of their own: the report is never
// trimmed, so no sweep reads it.
const noPrPath = (dataDir: string) => join(dataDir, "worktree-no-pr.json");

/** The `SweepReportRepository` port over two files in `dataDir`. */
export class FsSweepReportRepository implements SweepReportRepository {
  constructor(private readonly dataDir: string) {}

  async open(): Promise<void> {
    const path = sweepReportPath(this.dataDir);
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, "");
  }

  async append(entry: SweepEntry): Promise<void> {
    const path = sweepReportPath(this.dataDir);
    await appendFile(path, `${JSON.stringify(entry)}\n`);
  }

  /** Every line of the report; none when there is no report. */
  async entries(): Promise<SweepEntry[]> {
    const text = await textOf(sweepReportPath(this.dataDir));
    return text.split("\n").flatMap((line) => {
      try {
        return [JSON.parse(line) as SweepEntry];
      } catch {
        // The empty last line, or one a killed process left half written.
        return [];
      }
    });
  }

  /** The report lines of the last sweep recorded in `dataDir`; empty when none. */
  async lastSweep(): Promise<SweepEntry[]> {
    const entries = await this.entries();
    const last = entries.at(-1)?.sweep;
    return entries.filter((entry) => entry.sweep === last);
  }

  /** When each commit was last tried and got no PR, by `attemptKey`. */
  async noPrAttempts(): Promise<Map<string, string>> {
    const text = await textOf(noPrPath(this.dataDir));
    try {
      return new Map(
        Object.entries(JSON.parse(text) as Record<string, string>),
      );
    } catch {
      // None recorded yet, or a damaged file: only the order of tries is lost.
      return new Map();
    }
  }

  /** Adds a sweep's failed tries to those already remembered. */
  async rememberNoPr(
    before: ReadonlyMap<string, string>,
    entries: readonly SweepEntry[],
  ): Promise<void> {
    const failed = entries.flatMap((e) =>
      e.noPr && e.repo !== null && e.sha !== undefined
        ? [[attemptKey(e.repo, e.folder, e.sha), e.at] as const]
        : [],
    );
    if (failed.length === 0) return;
    const path = noPrPath(this.dataDir);
    const all = Object.fromEntries([...before, ...failed]);
    // Renamed into place, so a killed process leaves the old file whole.
    await writeFile(`${path}.tmp`, JSON.stringify(all));
    await rename(`${path}.tmp`, path);
  }
}
