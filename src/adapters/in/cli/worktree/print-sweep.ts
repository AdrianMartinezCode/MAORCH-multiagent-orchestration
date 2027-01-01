import type { SweepEntry } from "../../../../core/worktree/domain/model/sweep-report.ts";

/** One line per thing a sweep did, then how many of each. */
export function printSweep(
  out: (line: string) => void,
  entries: readonly SweepEntry[],
): void {
  const totals = { removed: 0, "pr-opened": 0, kept: 0, waiting: 0 };
  for (const e of entries) {
    totals[e.action]++;
    const details = [
      e.reason,
      ...(e.pr ? [e.pr] : []),
      ...(e.movedTo
        ? [`ignored or untracked files moved to ${e.movedTo}`]
        : []),
    ];
    out(`${e.folder}  ${e.action}  ${details.join("  ")}`);
  }
  const counts = Object.entries(totals).map(([a, n]) => `${a} ${n}`);
  out(`totals: ${counts.join(", ")}`);
}
