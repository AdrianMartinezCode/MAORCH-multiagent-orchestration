// What may happen to a commit (docs/plan/worktree-sweep/spec.md).

import type { RemoteFacts, TipRead } from "./repo-facts.ts";

export type PrRef = {
  readonly number: number;
  readonly state: "open" | "closed" | "merged";
};

/** What was read about one commit: a worktree's HEAD or an `agent/` branch tip. */
export type TipFacts = {
  /** Reachable from the live default branch. */
  readonly onDefault: boolean;
  /** Its changes are on the default branch by squash or rebase. */
  readonly landed: boolean;
  /** A PR whose head holds the tip; "unknown" when GitHub could not be asked. */
  readonly pr: PrRef | null | "unknown";
  /** A ref that `git ls-remote` lists right now holds the tip. */
  readonly onRemote: boolean;
  /** A live remote branch that holds the tip; `exact` when the tip is its head. */
  readonly remoteBranch: {
    readonly name: string;
    readonly exact: boolean;
  } | null;
  /** The net change against the merge base is empty. */
  readonly noChange: boolean;
  /** Another agentbus tip that holds this one. */
  readonly outerTip: string | null;
  /** The human's own local branches that hold the tip. */
  readonly localBranches: readonly string[];
};

/** `tip` with what its change against the default branch showed. */
export const withChange = (
  tip: TipFacts,
  change: Pick<TipFacts, "noChange" | "landed">,
): TipFacts => ({ ...tip, ...change });

export type Outcome =
  | { readonly action: "remove"; readonly reason: string }
  | {
      readonly action: "open-pr";
      readonly branch: string;
      readonly reason: string;
    }
  | { readonly action: "push-pr"; readonly reason: string }
  | { readonly action: "wait"; readonly for: string; readonly reason: string }
  | { readonly action: "keep"; readonly reason: string };

const remove = (reason: string): Outcome => ({ action: "remove", reason });
const keep = (reason: string): Outcome => ({ action: "keep", reason });

/** What may happen to a commit; the first row of the spec's table that matches. */
export function tipOutcome(tip: TipFacts): Outcome {
  if (tip.onDefault) return remove("on the default branch");
  if (tip.landed) return remove("landed on the default branch");
  if (tip.pr === "unknown") return keep("pull requests could not be listed");
  if (tip.pr) {
    // A PR in any state counts as decided: never push these commits again.
    const { state, number } = tip.pr;
    return tip.onRemote
      ? remove(`on the remote, in ${state} PR #${number}`)
      : keep(`in ${state} PR #${number}, but no longer on the remote`);
  }
  if (tip.noChange) return keep("no net change against the default branch");
  const remote = tip.remoteBranch;
  if (remote?.exact) {
    return {
      action: "open-pr",
      branch: remote.name,
      reason: `on remote branch ${remote.name}, with no PR`,
    };
  }
  if (remote) return keep(`inside remote branch ${remote.name}, with no PR`);
  if (tip.outerTip !== null) {
    return {
      action: "wait",
      for: tip.outerTip,
      reason: `held by ${tip.outerTip.slice(0, 7)}, which goes first`,
    };
  }
  if (tip.localBranches.length > 0) {
    return keep(`in your local branch ${tip.localBranches.join(", ")}`);
  }
  return { action: "push-pr", reason: "on no remote" };
}

/** The outcome of one commit from what was read, saying why when it could not be. */
export function outcomeOf(
  read: TipRead | undefined,
  remote: RemoteFacts,
  fetch: boolean,
  defaultMissing: boolean,
): Outcome {
  if (!read || "unknown" in read) {
    const why = read?.unknown ?? "the commit could not be read";
    return {
      action: "keep",
      reason: defaultMissing && !fetch ? `${why}: a fetch is needed` : why,
    };
  }
  if (read.pr === "unknown" && !read.onDefault && !read.landed) {
    const { prs } = remote;
    const reason =
      "unknown" in prs
        ? `pull requests could not be listed: ${prs.unknown}`
        : !prs.complete
          ? "the pull request list was cut short, so it may have one"
          : fetch
            ? "a pull request head could not be read"
            : "a pull request head is not in this clone: a fetch is needed";
    return { action: "keep", reason };
  }
  return tipOutcome(read);
}

/** The local copy goes only when every one of its tips may. */
export function removable(outcomes: readonly Outcome[]): boolean {
  return outcomes.length > 0 && outcomes.every((o) => o.action === "remove");
}

/** A file in one commit; null when the commit does not have it. */
export type FileState = { mode: string; blob: string } | null;

/**
 * The default branch commit at which every file the tip changed is as in the
 * tip, or null. `changed` is the tip's net change against the merge base;
 * `commits` are the first-parent commits after it, oldest first, each with the
 * files it changed.
 */
export function landedCommit(
  changed: ReadonlyMap<string, FileState>,
  commits: Iterable<{ sha: string; files: ReadonlyMap<string, FileState> }>,
): string | null {
  if (changed.size === 0) return null;
  // At the merge base every changed file differs from the tip, so none matches.
  const matched = new Set<string>();
  for (const commit of commits) {
    for (const [path, state] of commit.files) {
      const want = changed.get(path);
      if (want === undefined) continue;
      if (want?.blob === state?.blob && want?.mode === state?.mode) {
        matched.add(path);
      } else {
        matched.delete(path);
      }
    }
    if (matched.size === changed.size) return commit.sha;
  }
  return null;
}

/** A merged PR as GitHub lists it, with what git says about it. Times in ms. */
export type MergedPr = {
  readonly number: number;
  readonly base: string;
  readonly containsTip: boolean;
  readonly mergeOnDefault: boolean;
  readonly mergedAt: number;
};

/** The merged PR that landed a tip committed at `committedAt`, or null. */
export function landedPr(
  committedAt: number,
  prs: readonly MergedPr[],
  defaultBranch: string,
): number | null {
  const found = prs.find(
    (pr) =>
      pr.base === defaultBranch &&
      pr.containsTip &&
      pr.mergeOnDefault &&
      committedAt <= pr.mergedAt,
  );
  return found?.number ?? null;
}
