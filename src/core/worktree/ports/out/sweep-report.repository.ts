import type { SweepEntry } from "../../domain/model/sweep-report.ts";

/**
 * What the worktree and branch sweeps did, kept between runs, and the tries
 * that got no pull request.
 */
export interface SweepReportRepository {
  /**
   * Rejects when an entry cannot be written: a sweep asks before it changes
   * anything.
   */
  open(): Promise<void>;
  /** Writes one entry, as it happens. */
  append(entry: SweepEntry): Promise<void>;
  /** Every entry recorded, oldest first; empty when none. */
  entries(): Promise<SweepEntry[]>;
  /** The entries of the last sweep recorded; empty when none. */
  lastSweep(): Promise<SweepEntry[]>;
  /** When each commit was last tried and got no PR, by `attemptKey`. */
  noPrAttempts(): Promise<Map<string, string>>;
  /** Adds the failed tries of `entries` to those of `before`. */
  rememberNoPr(
    before: ReadonlyMap<string, string>,
    entries: readonly SweepEntry[],
  ): Promise<void>;
}
