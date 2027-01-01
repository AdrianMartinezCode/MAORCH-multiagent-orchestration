// The old `VersionSource` over `GitTargetHistoryReader`.
import type { VersionSource } from "../../../ports/versions.ts";
import { GitTargetHistoryReader } from "./git-target-history.reader.ts";

export class GitVersions implements VersionSource {
  commits(dir: string, since?: string) {
    return new GitTargetHistoryReader().commits(dir, since);
  }
}

/**
 * The commits of every folder in `dirs`, read before the view runs (ADR 0171).
 * The answer comes from those results; a folder or `since` it was not asked for
 * falls back to a read at once.
 */
export async function gitVersionsFor(
  dirs: string[],
  since?: string,
): Promise<VersionSource> {
  const reader = new GitTargetHistoryReader();
  const results = await reader.commitsOf(dirs, since);
  return {
    commits: (dir, s) =>
      (s === since ? results.get(dir) : undefined) ?? reader.commits(dir, s),
  };
}
