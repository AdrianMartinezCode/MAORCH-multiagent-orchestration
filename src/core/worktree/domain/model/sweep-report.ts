// What a worktree and branch sweep did, one entry per thing.

export type SweepAction = "removed" | "pr-opened" | "kept" | "waiting";

export type SweepEntry = {
  /** When this sweep started, ISO; the same on all its lines. */
  sweep: string;
  at: string;
  repo: string | null;
  folder: string;
  action: SweepAction;
  reason: string;
  /** The commit a push or PR is about. */
  sha?: string;
  /** The remote branch pushed to. */
  pushed?: string;
  /** The PR's URL. */
  pr?: string;
  /** The commit was tried and got no PR: later sweeps try the others first. */
  noPr?: true;
  deleted?: {
    worktree?: { path: string; head: string | null };
    branch?: { name: string; sha: string };
  };
  /** Where `runs/` or `data/browser/` were moved. */
  movedTo?: string;
  /** The refs that keep the deleted commits for 30 days. */
  saved?: string[];
};

export type SweepReport = {
  sweep: string;
  entries: SweepEntry[];
  totals: Record<SweepAction, number>;
  /** As the plan's: the processes of other users that could not be inspected. */
  unreadProcesses: number;
};
