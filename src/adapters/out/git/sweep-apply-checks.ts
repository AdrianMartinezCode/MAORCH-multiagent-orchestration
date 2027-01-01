// What the worktree and branch sweep asks again right before each change
// (docs/plan/worktree-sweep/spec.md): is the item still as the plan saw it, and
// does anything hold it, or an item whose commits the change would publish.
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import {
  agentbusBranch,
  type InstanceName,
  parseWorktreeFolder,
} from "../../../core/worktree/domain/model/instance-name.ts";
import type {
  LocalRepo,
  RemoteFacts,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import {
  type SweepItem,
  type SweepPlan,
  workspaceBranches,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import { FindWorktreeHoldQuery } from "../../../core/worktree/queries/find-worktree-hold/find-worktree-hold.query.ts";
import type { ApplyDeps } from "./sweep-apply.ts";
import { diskTime } from "./sweep-items.ts";
import { commitTimes } from "./sweep-local-facts.ts";
import { unpublishedCommits } from "./sweep-push-facts.ts";

/** The name of an item: of its folder, or of a loose branch with none. */
export const nameOf = (item: SweepItem, agents: readonly AgentId[]) =>
  parseWorktreeFolder(item.folder) ??
  (item.branch && agentbusBranch(item.branch.name, agents));

/** How the repo no longer is as the plan saw it for this item, or null. */
export function changedSince(
  repo: LocalRepo,
  item: SweepItem,
  name: InstanceName,
): string | null {
  const index = repo.worktrees.findIndex((w) => w.path === item.path);
  const entry = repo.worktrees[index];
  if (item.path !== null) {
    if (!entry || index === 0) return "the worktree changed since the plan";
    if (entry.head !== item.head?.sha) return "HEAD moved since the plan";
  }
  const elsewhere = repo.worktrees.find(
    (w) => w.branch === name.branch && w.path !== item.path,
  );
  if (elsewhere) return `${name.branch} is checked out in ${elsewhere.path}`;
  if (item.branch) {
    const current = repo.branches.find((b) => b.name === name.branch);
    if (current?.sha !== item.branch.sha) {
      return "the branch moved since the plan";
    }
  }
  return null;
}

/** Asked last, with nothing awaited between it and the change that follows. */
export function heldNow(
  deps: ApplyDeps,
  item: SweepItem,
  name: InstanceName,
  dir: string,
  times: Map<string, number>,
): string | null {
  if (deps.signal?.aborted) return "the sweep was stopped";
  const lastWrite = Math.max(
    diskTime(dir, item.path, name.branch),
    ...times.values(),
  );
  const now = deps.now?.() ?? Date.now();
  const holdOf = deps.findWorktreeHold.execute(new FindWorktreeHoldQuery(now));
  const held = holdOf(name, lastWrite);
  return held === null ? null : `held: ${held}`;
}

/**
 * Reads which other items have commits that a push of `sha` would publish too.
 * The returned check says why one of them is held now, or null; like `heldNow`,
 * it awaits nothing.
 */
export async function othersHeld(
  deps: ApplyDeps,
  { items, agents }: SweepPlan,
  item: SweepItem,
  sha: string,
  dir: string,
  remote: RemoteFacts,
  local: LocalRepo,
): Promise<() => string | null> {
  const others = items.filter((o) => o !== item && o.repo === dir);
  const publishedBy = await unpublishedCommits(
    dir,
    remote,
    [sha, ...others.flatMap((o) => o.tips.map((t) => t.sha))],
    workspaceBranches(local, agents, items),
  );
  const pushed = publishedBy(sha);
  const sharing = others.flatMap((other) => {
    const name = nameOf(other, agents);
    return other.tips.flatMap((tip) => {
      const commit = [...publishedBy(tip.sha)].find((c) => pushed.has(c));
      return name && commit ? [{ other, name, tip: tip.sha, commit }] : [];
    });
  });
  const times = await commitTimes(dir, [sha, ...sharing.map((s) => s.tip)]);
  return () => {
    for (const { other, name, tip, commit } of sharing) {
      const time = new Map([[tip, times.get(tip) ?? 0]]);
      const held = heldNow(deps, other, name, dir, time);
      if (held !== null) {
        return `holds commit ${commit.slice(0, 7)} of ${other.folder}, which is ${held}`;
      }
    }
    return null;
  };
}
