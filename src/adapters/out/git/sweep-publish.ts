// How the worktree and branch sweep publishes one commit: its own branch, never
// forced, and a draft pull request, after everything is read and asked again.
import { accessSync, constants, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  pushBranch,
  SWEEP_BRANCH_PREFIX,
} from "../../../core/worktree/domain/model/instance-name.ts";
import { sameRepo } from "../../../core/worktree/domain/model/push-scan.ts";
import type { LocalRepo } from "../../../core/worktree/domain/model/repo-facts.ts";
import {
  MAX_OPEN_SWEEP_PRS,
  ownBranches,
  type SweepItem,
  type SweepPlan,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import { outcomeOf } from "../../../core/worktree/domain/model/tip-outcome.ts";
import type { ApplyDeps, Result } from "./sweep-apply.ts";
import {
  changedSince,
  heldNow,
  nameOf,
  othersHeld,
} from "./sweep-apply-checks.ts";
import { git, message } from "./sweep-exec.ts";
import { commitTimes, readRepo, repoOf } from "./sweep-local-facts.ts";
import { huntCheck, pullRequestFor, scannedPush } from "./sweep-publication.ts";
import { readRemote } from "./sweep-remote-facts.ts";
import { kept } from "./sweep-remove.ts";
import { readTips } from "./sweep-tip-facts.ts";

/** The `pre-push` file git looks for when a push runs in `folder`. */
async function prePushHook(folder: string): Promise<string> {
  const path = await git(folder, ["rev-parse", "--git-path", "hooks/pre-push"]);
  return resolve(folder, path.replace(/\n$/, ""));
}

/** Git runs a hook only when its file is executable. */
function runs(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** False for a bare repository, or a main checkout that is not there. */
async function isCheckout(path: string, commonDir: string): Promise<boolean> {
  if (!existsSync(path)) return false;
  const inside = await git(path, ["rev-parse", "--is-inside-work-tree"]);
  return inside.trim() === "true" && (await repoOf(path)) === commonDir;
}

/**
 * Where to push from so that git finds the `pre-push` hook, or why it would be
 * skipped (ADR 0208). That is the main checkout, or the git dir when there is
 * none. Never the item's worktree: an agent writes it.
 */
async function pushFolder(
  { commonDir, worktrees }: LocalRepo,
  item: SweepItem,
): Promise<{ dir: string } | { keep: string }> {
  const main = worktrees[0]?.path;
  const dir = main && (await isCheckout(main, commonDir)) ? main : commonDir;
  const hook = await prePushHook(dir);
  const hooks = dirname(hook);
  // Git's own folder may be absent; one that `core.hooksPath` names may not.
  if (hooks !== join(commonDir, "hooks") && !existsSync(hooks)) {
    return {
      keep: `the hooks folder ${hooks} is missing, so a pre-push hook could be skipped`,
    };
  }
  if (
    item.path !== null &&
    existsSync(item.path) &&
    !runs(hook) &&
    runs(await prePushHook(item.path))
  ) {
    return {
      keep: `only the item's worktree has a pre-push hook, so a push from ${dir} would skip it`,
    };
  }
  return { dir };
}

/**
 * Pushes one commit to its own `agentbus/*` branch, never forced, and opens a
 * draft PR from it, so that every PR of the sweep counts toward the limit. A
 * commit already on a remote branch gets that branch too.
 */
export async function publish(
  deps: ApplyDeps,
  item: SweepItem,
  sha: string,
  dir: string,
  plan: SweepPlan,
): Promise<Result> {
  const { knownRepos, agents } = plan;
  const name = nameOf(item, agents);
  if (!name) return kept("not a name the sweep pushes");
  const remote = await readRemote(dir, { gh: deps.gh, fetch: true });
  if ("unknown" in remote.prs) {
    return kept(`pull requests could not be listed: ${remote.prs.unknown}`);
  }
  const local = await readRepo(dir);
  const reads = await readTips(dir, remote, [sha], ownBranches(local, agents));
  const outcome = outcomeOf(reads.get(sha), remote, true, false);
  if (outcome.action !== "push-pr" && outcome.action !== "open-pr") {
    return kept(outcome.reason);
  }
  // The repository may have turned public since the plan.
  const hunted = await huntCheck(deps.findHuntOrigin, local, remote)(name, sha);
  if (hunted !== null) return kept(hunted);
  const open = remote.prs.list.filter(
    (pr) =>
      pr.state === "open" && pr.headBranch.startsWith(SWEEP_BRANCH_PREFIX),
  ).length;
  if (open >= MAX_OPEN_SWEEP_PRS) {
    const reason = `waits: ${open} sweep pull requests are already open in this repository`;
    return { action: "waiting", reason, sha };
  }
  // A commit on a remote branch publishes nothing new.
  if (outcome.action === "push-pr") {
    const tip = { sha, outcome };
    const scanned = await scannedPush(dir, remote, tip, name, knownRepos);
    if (!scanned.push) return kept(scanned.outcome.reason);
  }
  // Also for `open-pr`, which `scannedPush` does not see.
  const text = await pullRequestFor(dir, remote, sha, name, knownRepos);
  if ("keep" in text) return kept(text.keep);
  const branch = pushBranch(name.thread, sha);
  const times = await commitTimes(dir, [sha]);
  const from = await pushFolder(local, item);
  if ("keep" in from) return kept(from.keep);
  // `pushurl` or `pushInsteadOf` can send a push to a repo nothing was checked on.
  const pushUrls = (
    await git(from.dir, ["remote", "get-url", "--push", "--all", "origin"])
  )
    .trim()
    .split("\n");
  if (pushUrls.length !== 1 || !sameRepo(pushUrls[0] ?? "", remote.url)) {
    return kept("origin pushes to another place than it fetches from");
  }

  const otherHeld = await othersHeld(deps, plan, item, sha, dir, remote, local);
  const changed = changedSince(await readRepo(dir), item, name);
  if (changed !== null) return kept(changed);
  const held = heldNow(deps, item, name, dir, times);
  if (held !== null) return kept(held);
  const waits = otherHeld();
  if (waits !== null) return { action: "waiting", reason: waits, sha };
  await git(from.dir, [
    "push",
    "--no-follow-tags",
    "--no-recurse-submodules",
    "origin",
    `${sha}:refs/heads/${branch}`,
  ]);
  try {
    const url = await deps.gh(
      [
        "pr",
        "create",
        "--repo",
        remote.url,
        "--draft",
        "--head",
        branch,
        "--base",
        remote.defaultBranch,
        "--title",
        text.title,
        "--body",
        text.body,
      ],
      dir,
    );
    return {
      action: "pr-opened",
      reason: outcome.reason,
      sha,
      pushed: branch,
      pr: url.trim(),
    };
  } catch (error) {
    // A later sweep finds the branch and opens the PR.
    const reason = `pushed, but no pull request was opened: ${message(error)}`;
    return { ...kept(reason), sha, pushed: branch };
  }
}
