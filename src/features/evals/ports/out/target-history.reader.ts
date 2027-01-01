import type { VersionMarker } from "../../domain/model/scorecard.ts";

/** Where a target's versions come from: the commits that touched its folder (ADR 0162 §2). */
export interface TargetHistoryReader {
  /** Newest first; `since` is an ISO time. Empty when `dir` is not in a repo. */
  commits(dir: string, since?: string): VersionMarker[];
  /**
   * `commits` of every folder in `dirs`, by folder, read with async `git log`
   * calls (at most 8 together) so the event loop is free meanwhile (ADR 0171).
   */
  commitsOf(
    dirs: readonly string[],
    since?: string,
  ): Promise<ReadonlyMap<string, VersionMarker[]>>;
}
