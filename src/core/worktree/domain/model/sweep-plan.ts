// The plan of the worktree and branch sweep (docs/plan/worktree-sweep/spec.md):
// its items, what each one does, and how their pull requests share a repo.

import type { AgentId } from "../../../agent/domain/model/agent-id.ts";
import {
  agentbusBranch,
  type InstanceName,
  SWEEP_BRANCH_PREFIX,
} from "./instance-name.ts";
import type {
  Branch,
  LocalRepo,
  RemoteFacts,
  WorktreeState,
} from "./repo-facts.ts";
import type { Outcome } from "./tip-outcome.ts";

export type Action = Outcome["action"];

/** One commit of an item and what may happen to it. */
export type SweepTip = {
  sha: string;
  outcome: Outcome;
  /** Set on a `push-pr` tip: the remote branch and how many commits it publishes. */
  push?: { branch: string; commits: number };
};

/** A worktree, an `agent/` branch, or both, of one name in one repo. */
export type SweepItem = {
  /** The repo's git common dir; null when the folder could not be read. */
  repo: string | null;
  folder: string;
  /** `static` is a static agent's own worktree, only reported. */
  kind: "instance" | "static";
  /** The worktree folder; null for a branch with no worktree here. */
  path: string | null;
  /** The HEAD the plan read in that worktree; `branch` is null when detached. */
  head: { sha: string | null; branch: string | null } | null;
  /** The `agent/` branch and the sha it must still have when it is deleted. */
  branch: { name: string; sha: string } | null;
  tips: SweepTip[];
  /** What happens to the item. It is removed only when this is `remove`. */
  action: Action;
  reason: string;
  /** Why nothing of it may be pushed or removed, or null. */
  held: string | null;
  /** `runs/` or `data/browser/` must be moved away before the folder goes. */
  moveRuns: boolean;
};

export type SweepRepo = {
  commonDir: string;
  /** Why the repo or its `origin` could not be read, or null. */
  error: string | null;
  url: string | null;
  defaultBranch: string | null;
  defaultSha: string | null;
  /** Eval trial worktrees, only counted. */
  evalTrials: number;
};

export type SweepPlan = {
  repos: SweepRepo[];
  items: SweepItem[];
  totals: Record<Action, number>;
  /** The common dir of every repo found, for the scan of a push. */
  knownRepos: string[];
  /** Every agent's id; they tell which loose branches are agentbus's. */
  agents: AgentId[];
  /** Processes of other users the check of folders in use could not inspect. */
  unreadProcesses: number;
};

export const attemptKey = (repo: string, folder: string, sha: string) =>
  [repo, folder, sha].join("\0");

export const MAX_OPEN_SWEEP_PRS = 5;

/** An instance being planned: what was found, before any decision. */
export type Found = {
  name: InstanceName;
  path: string | null;
  head: SweepItem["head"];
  branch: SweepItem["branch"];
  status: WorktreeState | null;
  /** Why nothing of it may be pushed or removed, apart from holds. */
  refusal: string | null;
  /** Why its folder stays; its commits may still get a PR. */
  blockers: string[];
};

export const shasOf = (found: Pick<Found, "head" | "branch">) =>
  [
    ...new Set([found.head?.sha, found.branch?.sha].filter((sha) => !!sha)),
  ] as string[];

/** The local branches the sweep does not take: holding a commit keeps it. */
export const ownBranches = (repo: LocalRepo, agents: readonly AgentId[]) =>
  repo.branches.filter((b) => !agentbusBranch(b.name, agents));

/**
 * The own branches that no item's worktree has checked out: what they reach is
 * no held item's own. An item's agent may have made the others itself.
 */
export function workspaceBranches(
  repo: LocalRepo,
  agents: readonly AgentId[],
  items: readonly SweepItem[],
): Branch[] {
  const paths = new Set(items.map((item) => item.path));
  const inItems = new Set(
    repo.worktrees.filter((w) => paths.has(w.path)).map((w) => w.branch),
  );
  return ownBranches(repo, agents).filter((b) => !inItems.has(b.name));
}

const PRECEDENCE: readonly Action[] = [
  "push-pr",
  "open-pr",
  "keep",
  "wait",
  "remove",
];

/** The item's action and reason from its commits and what keeps its folder. */
export function summarize(found: Found, tips: readonly SweepTip[]) {
  const action = PRECEDENCE.find((a) =>
    tips.some((t) => t.outcome.action === a),
  );
  const reasons = tips
    .filter((t) => action === "remove" || t.outcome.action !== "remove")
    .map((t) => t.outcome.reason);
  let reason = [...new Set(reasons)].join("; ") || "no commit could be read";
  const blockers = found.refusal === null ? found.blockers : [];
  if (blockers.length > 0) {
    reason = `${blockers.join("; ")}; commits: ${reason}`;
  }
  const other = found.head?.branch;
  if (other && other !== found.name.branch) {
    reason += `; the worktree is on branch ${other}, which is never deleted`;
  }
  return {
    action:
      action === undefined || (action === "remove" && blockers.length > 0)
        ? ("keep" as const)
        : action,
    reason,
  };
}

/**
 * One pull request per commit, none for a commit another item holds back, and
 * at most five open sweep pull requests in a repo. A commit that was tried and
 * got no PR takes a slot after those not yet tried, the longest ago first, so
 * that one that keeps failing blocks none for ever.
 */
export function oneRequestPerCommit(
  items: SweepItem[],
  instances: readonly Found[],
  remote: RemoteFacts,
  triedAt: (folder: string, sha: string) => string,
  heldInside: (sha: string) => string | undefined,
): void {
  const held = new Map(
    items.flatMap((item) =>
      item.held === null ? [] : item.tips.map((t) => [t.sha, item.folder]),
    ),
  );
  const taken = new Map<string, string>();
  let open =
    "list" in remote.prs
      ? remote.prs.list.filter(
          (pr) =>
            pr.state === "open" &&
            pr.headBranch.startsWith(SWEEP_BRANCH_PREFIX),
        ).length
      : 0;
  // The sort is stable: the rest stays in folder order.
  const asking = items
    .flatMap((item) =>
      item.tips
        .filter(
          ({ outcome }) =>
            outcome.action === "push-pr" || outcome.action === "open-pr",
        )
        .map((tip) => ({ item, tip, at: triedAt(item.folder, tip.sha) })),
    )
    .sort((a, b) => a.at.localeCompare(b.at));
  const waiting = new Map<SweepTip, SweepTip>();
  for (const { item, tip } of asking) {
    const other = held.get(tip.sha) ?? taken.get(tip.sha);
    const inside = heldInside(tip.sha);
    let reason: string;
    if (other !== undefined) {
      reason = `the same commit as ${other}, which goes first`;
    } else if (inside !== undefined) {
      reason = inside;
    } else if (open >= MAX_OPEN_SWEEP_PRS) {
      reason = `waits: ${MAX_OPEN_SWEEP_PRS} sweep pull requests are already open or planned in this repository`;
    } else {
      taken.set(tip.sha, item.folder);
      open++;
      continue;
    }
    const outcome = { action: "wait" as const, for: tip.sha, reason };
    waiting.set(tip, { sha: tip.sha, outcome });
  }
  for (const item of items) {
    if (!item.tips.some((tip) => waiting.has(tip))) continue;
    item.tips = item.tips.map((tip) => waiting.get(tip) ?? tip);
    const found = instances.find((f) => f.name.folder === item.folder);
    if (found) Object.assign(item, summarize(found, item.tips));
  }
}

/**
 * A commit waiting for the one that holds it says so when that one is kept, and
 * why. Only the reason changes.
 */
export function sayWhyHolderStays(
  items: SweepItem[],
  instances: readonly Found[],
): void {
  const all = items.flatMap((item) => item.tips);
  /** Why the commit is kept; undefined when a sweep may still publish it. */
  const keptFor = (sha: string) => {
    const same = all.filter((t) => t.sha === sha).map((t) => t.outcome);
    const goes = same.some(
      (o) => o.action === "push-pr" || o.action === "open-pr",
    );
    return goes ? undefined : same.find((o) => o.action === "keep")?.reason;
  };
  for (const item of items) {
    let changed = false;
    item.tips = item.tips.map((tip) => {
      const { outcome } = tip;
      // A commit waiting for itself waits for a pull request, not a holder.
      if (outcome.action !== "wait" || outcome.for === tip.sha) return tip;
      const why = keptFor(outcome.for);
      if (why === undefined) return tip;
      changed = true;
      const reason = `held by ${outcome.for.slice(0, 7)}, which is kept: ${why}`;
      return { sha: tip.sha, outcome: { ...outcome, reason } };
    });
    const found = instances.find((f) => f.name.folder === item.folder);
    if (changed && found) Object.assign(item, summarize(found, item.tips));
  }
}
