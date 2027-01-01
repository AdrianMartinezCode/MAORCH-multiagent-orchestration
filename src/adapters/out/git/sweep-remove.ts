// How the worktree and branch sweep removes one item: rule and read by turns,
// what the plan read is read again right before the folder and the branch go.
import { existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import {
  folderBlockers,
  KEPT_TASK,
  movedAside,
} from "../../../core/worktree/domain/model/folder-blockers.ts";
import type { InstanceName } from "../../../core/worktree/domain/model/instance-name.ts";
import type { WorktreeState } from "../../../core/worktree/domain/model/repo-facts.ts";
import {
  ownBranches,
  type SweepItem,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import { outcomeOf } from "../../../core/worktree/domain/model/tip-outcome.ts";
import { CheckKeptAfterTimeoutQuery } from "../../../core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.query.ts";
import type { ApplyDeps, Result } from "./sweep-apply.ts";
import { changedSince, heldNow, nameOf } from "./sweep-apply-checks.ts";
import { CutShort, git, message } from "./sweep-exec.ts";
import {
  commitTimes,
  readRepo,
  readWorktree,
  repoOf,
} from "./sweep-local-facts.ts";
import { readRemote } from "./sweep-remote-facts.ts";
import { readTips } from "./sweep-tip-facts.ts";
import { markRemoving } from "./worktree.ts";

/** A large folder takes minutes to delete, and a kill leaves it half removed. */
export const REMOVE_TIMEOUT_MS = 600_000;

export const kept = (reason: string): Result => ({ action: "kept", reason });

/**
 * Why the remote no longer lets the item go, or when its commits were made.
 * These slow reads come first, before the folder is marked as being removed,
 * so that a turn can still take it meanwhile.
 */
async function recheckRemote(
  deps: ApplyDeps,
  item: SweepItem,
  dir: string,
  agents: readonly AgentId[],
): Promise<{ keep: string } | { times: Map<string, number> }> {
  if (item.tips.length === 0) return { keep: "no commit could be read" };
  const remote = await readRemote(dir, { gh: deps.gh, fetch: true });
  const shas = item.tips.map((tip) => tip.sha);
  const reads = await readTips(
    dir,
    remote,
    shas,
    ownBranches(await readRepo(dir), agents),
  );
  for (const sha of shas) {
    const outcome = outcomeOf(reads.get(sha), remote, true, false);
    if (outcome.action !== "remove") return { keep: outcome.reason };
  }
  return { times: await commitTimes(dir, shas) };
}

/**
 * Why the item must stay after all, or what to move aside first. All local, so
 * the reads are fresh when the folder goes.
 */
async function recheckLocal(
  deps: ApplyDeps,
  item: SweepItem,
  name: InstanceName,
  dir: string,
  times: Map<string, number>,
): Promise<{ keep: string } | { aside: string[] }> {
  const repo = await readRepo(dir);
  const changed = changedSince(repo, item, name);
  if (changed !== null) return { keep: changed };
  const entry = repo.worktrees.find((w) => w.path === item.path);

  let status: WorktreeState | null = null;
  if (entry) {
    let head = { sha: entry.head, branch: entry.branch };
    if (existsSync(entry.path)) {
      if ((await repoOf(entry.path)) !== dir) {
        return { keep: "the folder now belongs to another repository" };
      }
      status = await readWorktree(entry.path);
      head = { sha: status.head, branch: status.branch };
    }
    if (head.sha !== item.head?.sha || head.branch !== item.head?.branch) {
      return { keep: "HEAD moved since the plan" };
    }
  }
  const blockers = [
    ...(deps.checkKeptAfterTimeout.execute(
      new CheckKeptAfterTimeoutQuery(name.thread),
    )
      ? [KEPT_TASK]
      : []),
    ...(status
      ? folderBlockers(status, entry?.locked ?? false)
      : entry?.locked
        ? ["the worktree is locked"]
        : []),
  ];
  if (blockers.length > 0) return { keep: blockers.join("; ") };

  const held = heldNow(deps, item, name, dir, times);
  if (held !== null) return { keep: held };
  return {
    aside: [...(status?.untracked ?? []), ...(status?.ignored ?? [])].filter(
      movedAside,
    ),
  };
}

/**
 * Moves `entries` to a folder of their own under `filesDir`, never over what an
 * earlier sweep moved there. Returns the folder and a way back.
 */
async function moveAside(
  filesDir: string,
  folder: string,
  path: string,
  entries: readonly string[],
): Promise<{ to: string; undo: () => Promise<void> }> {
  let to = join(filesDir, folder);
  const taken = () => entries.some((entry) => existsSync(join(to, entry)));
  for (let n = 2; taken(); n++) to = join(filesDir, `${folder}-${n}`);
  const moved: [string, string][] = [];
  const undo = async () => {
    for (const [from, at] of moved.reverse()) {
      // A removal that was cut short may have deleted the folder around it.
      await mkdir(dirname(from), { recursive: true });
      await rename(at, from);
    }
  };
  try {
    for (const entry of entries) {
      const from = join(path, entry);
      const at = join(to, entry);
      await mkdir(dirname(at), { recursive: true });
      await rename(from, at);
      moved.push([from, at]);
    }
  } catch (error) {
    await undo();
    throw error;
  }
  return { to, undo };
}

/**
 * What a failed `git worktree remove` left, brought back where it can be.
 * `intact` when the folder is a whole worktree again. A removal that was killed
 * leaves git's record of the worktree and the folder partly deleted; one that
 * could not delete a file drops the record all the same.
 */
async function afterFailedRemoval(
  dir: string,
  path: string,
  error: unknown,
): Promise<{ intact: boolean; reason: string }> {
  const why = message(error);
  const half = (what: string) => ({
    intact: false,
    reason: `half removed: ${path} ${what}; no commit or branch was deleted: ${why}`,
  });
  try {
    if (!existsSync(path)) return half("is gone, but git did not finish");
    const { worktrees } = await readRepo(dir);
    if (!worktrees.some((w) => w.path === path)) {
      return half("is no longer a worktree, and what is left stays there");
    }
    // Otherwise git refused, and deleted nothing.
    if (!(error instanceof CutShort)) return { intact: true, reason: why };
    const link = join(path, ".git");
    // `repair` rewrites the file and still exits 1, saying it could not read it.
    const repair = existsSync(link)
      ? ""
      : await git(dir, ["worktree", "repair", path]).catch(message);
    // Without its own `.git`, git would read the repository around it.
    if (!existsSync(link)) return half(`has no .git file (${repair})`);
    // Creates the files that are missing, and writes over none.
    await git(path, ["checkout-index", "--all", "--quiet"]);
  } catch (failed) {
    return half(`could not be restored (${message(failed)})`);
  }
  const reason = `the removal was cut short and the tracked files were restored; ignored files may be gone: ${why}`;
  return { intact: true, reason };
}

/**
 * Removes the worktree, without `--force`, then the branch if it has not
 * moved. `ensureWorktree` refuses the folder meanwhile.
 */
export async function removeItem(
  deps: ApplyDeps,
  item: SweepItem,
  dir: string,
  agents: readonly AgentId[],
): Promise<Result> {
  const name = nameOf(item, agents);
  if (!name) return kept("not a name the sweep removes");
  const remote = await recheckRemote(deps, item, dir, agents);
  if ("keep" in remote) return kept(remote.keep);
  const release = markRemoving(item.folder);
  try {
    const check = await recheckLocal(deps, item, name, dir, remote.times);
    if ("keep" in check) return kept(check.keep);
    const result: Result = { action: "removed", reason: item.reason };
    const deleted: NonNullable<Result["deleted"]> = {};
    if (item.path !== null) {
      const aside =
        check.aside.length > 0
          ? await moveAside(deps.filesDir, item.folder, item.path, check.aside)
          : null;
      try {
        // Refuses changes, untracked files, locks and submodules.
        const limit = deps.removeTimeoutMs ?? REMOVE_TIMEOUT_MS;
        await git(dir, ["worktree", "remove", item.path], "", limit);
      } catch (error) {
        const left = await afterFailedRemoval(dir, item.path, error);
        if (!left.intact) {
          return { ...kept(left.reason), ...(aside && { movedTo: aside.to }) };
        }
        await aside?.undo();
        return kept(left.reason);
      }
      if (aside) result.movedTo = aside.to;
      deleted.worktree = { path: item.path, head: item.head?.sha ?? null };
    }
    if (item.branch) {
      try {
        // Fails when the branch is no longer at the expected commit.
        await git(dir, [
          "update-ref",
          "-d",
          `refs/heads/${item.branch.name}`,
          item.branch.sha,
        ]);
        deleted.branch = item.branch;
      } catch (error) {
        if (!deleted.worktree) throw error;
        result.reason += `; the branch was kept: ${message(error)}`;
      }
    }
    return { ...result, deleted };
  } finally {
    release();
  }
}
