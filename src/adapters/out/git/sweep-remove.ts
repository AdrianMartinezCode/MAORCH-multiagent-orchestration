// How the worktree and branch sweep removes one item: rule and read by turns,
// what the plan read is read again right before the folder and the branch go.
import { existsSync } from "node:fs";
import { mkdir, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import {
  folderBlockers,
  KEPT_TASK,
  MISSING_FOLDER,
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
import { restoreTracked } from "./restore-tracked.ts";
import type { ApplyDeps, Result } from "./sweep-apply.ts";
import { changedSince, heldNow, nameOf } from "./sweep-apply-checks.ts";
import { CutShort, git, message } from "./sweep-exec.ts";
import { readProcesses, whyInUse } from "./sweep-in-use.ts";
import {
  branchesInOperations,
  commitTimes,
  readRepo,
  readWorktree,
  repoOf,
} from "./sweep-local-facts.ts";
import { recentIn } from "./sweep-recent.ts";
import { readRemote } from "./sweep-remote-facts.ts";
import { type SavedCommit, saveCommit } from "./sweep-saved.ts";
import { readTips } from "./sweep-tip-facts.ts";
import {
  type Move,
  markRemoving,
  moveBack,
  removalRecord,
} from "./worktree.ts";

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
 * the reads are fresh when the folder goes; the slowest of them comes first.
 */
async function recheckLocal(
  deps: ApplyDeps,
  item: SweepItem,
  name: InstanceName,
  dir: string,
  times: Map<string, number>,
): Promise<{ keep: string } | { aside: string[] }> {
  // Walks the whole folder, so before git's reads of it, which stay fresh.
  const recent =
    item.path === null
      ? null
      : await recentIn(item.path, deps.now?.() ?? Date.now());
  const repo = await readRepo(dir);
  const changed = changedSince(repo, item, name);
  if (changed !== null) return { keep: changed };
  const entry = repo.worktrees.find((w) => w.path === item.path);

  let status: WorktreeState | null = null;
  if (entry) {
    // `git worktree remove` would drop the record all the same.
    if (!existsSync(entry.path)) return { keep: MISSING_FOLDER };
    if ((await repoOf(entry.path)) !== dir) {
      return { keep: "the folder now belongs to another repository" };
    }
    status = await readWorktree(entry.path);
    if (status.head !== item.head?.sha || status.branch !== item.head?.branch) {
      return { keep: "HEAD moved since the plan" };
    }
  }
  const blockers = [
    ...(deps.checkKeptAfterTimeout.execute(
      new CheckKeptAfterTimeoutQuery(name.thread),
    )
      ? [KEPT_TASK]
      : []),
    ...(status ? folderBlockers(status, entry?.locked ?? false) : []),
    ...(recent === null ? [] : [recent]),
  ];
  if (blockers.length > 0) return { keep: blockers.join("; ") };
  if (item.branch && (await branchesInOperations(dir)).has(name.branch)) {
    return { keep: `a rebase or bisect is working on ${name.branch}` };
  }

  // The last read: only `heldNow` and the change come after it.
  if (item.path !== null) {
    const processes = await (deps.readProcesses ?? readProcesses)();
    const used = await whyInUse(processes, item.path);
    if (used !== null) return { keep: used };
  }
  const held = heldNow(deps, item, name, dir, times);
  if (held !== null) return { keep: held };
  return {
    aside: [...(status?.untracked ?? []), ...(status?.ignored ?? [])].filter(
      movedAside,
    ),
  };
}

type Aside = {
  to: string;
  /** Moves everything back; false when something had to stay in `to`. */
  undo: () => boolean;
  /** A move out failed; `undo` is still to be asked. */
  failed?: { error: unknown };
};

/**
 * Moves `entries` to a folder of their own under `filesDir`, never over what an
 * earlier sweep moved there. `record` gets the moves before the first one.
 */
async function moveAside(
  filesDir: string,
  folder: string,
  path: string,
  entries: readonly string[],
  record: (moves: Move[]) => void,
): Promise<Aside> {
  let to = join(filesDir, folder);
  const taken = () => entries.some((entry) => existsSync(join(to, entry)));
  for (let n = 2; taken(); n++) to = join(filesDir, `${folder}-${n}`);
  // `resolve` drops a folder's trailing `/`.
  const moves = entries.map(
    (entry): Move => [resolve(path, entry), resolve(to, entry)],
  );
  // Written down first: a kill between two moves leaves each one findable.
  record(moves);
  // An entry not moved has nothing at its new place, and stays as it is. One
  // that cannot go back does not stop the others.
  const back = ([from, at]: Move) => {
    try {
      return moveBack(from, at);
    } catch {
      return false;
    }
  };
  const undo = () => moves.map(back).every(Boolean);
  try {
    for (const [from, at] of moves) {
      await mkdir(dirname(at), { recursive: true });
      await rename(from, at);
    }
  } catch (error) {
    return { to, undo, failed: { error } };
  }
  return { to, undo };
}

/**
 * What a failed `git worktree remove` left, brought back where it can be.
 * `intact` when the folder is a whole worktree again; `retry` when it is not,
 * but a later repair can still try. A removal that was killed leaves git's
 * record of the worktree and the folder partly deleted; one that could not
 * delete a file drops the record all the same.
 */
async function afterFailedRemoval(
  dir: string,
  path: string,
  error: unknown,
): Promise<{ intact: boolean; retry?: boolean; reason: string }> {
  const why = message(error);
  const half = (what: string, retry: boolean) => ({
    intact: false,
    retry,
    reason: `half removed: ${path} ${what}; no commit or branch was deleted: ${why}`,
  });
  try {
    if (!existsSync(path)) {
      return half("is gone, but git did not finish", false);
    }
    const { worktrees } = await readRepo(dir);
    if (!worktrees.some((w) => w.path === path)) {
      const what = "is no longer a worktree, and what is left stays there";
      return half(what, false);
    }
    // Otherwise git refused, and deleted nothing.
    if (!(error instanceof CutShort)) return { intact: true, reason: why };
    restoreTracked(dir, path);
  } catch (failed) {
    // Also when git's record could not be read: a repair reads it again.
    return half(`could not be restored (${message(failed)})`, true);
  }
  const reason = `the removal was cut short and the tracked files were restored; ignored files may be gone: ${why}`;
  return { intact: true, reason };
}

/** The commits a reflog names; none when there is no reflog. */
const reflogOf = async (dir: string, ref: string) =>
  (await git(dir, ["log", "-g", "--no-show-signature", "--format=%H", ref]))
    .split("\n")
    .filter((sha) => sha !== "");

/**
 * The newest of the commits that only the reflogs of the branch and of the
 * worktree's HEAD still hold, such as those a reset, amend or rebase left.
 */
async function reflogOnly(
  item: SweepItem,
  dir: string,
  tips: readonly string[],
): Promise<string[]> {
  const shas = new Set([
    ...(item.branch
      ? await reflogOf(dir, `refs/heads/${item.branch.name}`)
      : []),
    ...(item.path !== null && existsSync(item.path)
      ? await reflogOf(item.path, "HEAD")
      : []),
  ]);
  if (shas.size === 0) return [];
  const input = [...shas, ...tips.map((sha) => `^${sha}`)].join("\n");
  const args = ["rev-list", "--ignore-missing", "--stdin"];
  const out = await git(
    dir,
    [...args, "--not", "--remotes", "--tags"],
    `${input}\n`,
  );
  const lost = out.split("\n").filter((sha) => shas.has(sha));
  if (lost.length < 2) return lost;
  return (await git(dir, ["merge-base", "--independent", ...lost]))
    .split("\n")
    .filter((sha) => sha !== "");
}

/**
 * Saves what removing the item would leave without a hold: the branch to be
 * deleted, a detached HEAD and what only their reflogs hold. Rejects when a ref
 * cannot be written and read back. A changed branch or HEAD is found after
 * this, and keeps the item.
 */
async function saveDeleted(
  deps: ApplyDeps,
  item: SweepItem,
  dir: string,
): Promise<string[]> {
  const { folder, path, branch, head } = item;
  const commits: SavedCommit[] = [];
  if (branch) {
    const { name, sha } = branch;
    commits.push({ name, folder, path, sha, detached: false });
  }
  if (path !== null && head?.branch === null && head.sha !== null) {
    const { sha } = head;
    commits.push({ name: folder, folder, path, sha, detached: true });
  }
  const tips = commits.map((c) => c.sha);
  for (const sha of await reflogOnly(item, dir, tips)) {
    const name = branch?.name ?? folder;
    const detached = !branch;
    commits.push({ name, folder, path, sha, detached, reflog: true });
  }
  const now = deps.now?.() ?? Date.now();
  const refs: string[] = [];
  for (const commit of commits) {
    refs.push(await saveCommit(dir, commit, now));
  }
  return refs;
}

/**
 * Removes the worktree, without `--force`, then the branch if it has not
 * moved, after saving their commits. `ensureWorktree` refuses the folder
 * meanwhile.
 */
export async function removeItem(
  deps: ApplyDeps,
  item: SweepItem,
  dir: string,
  agents: readonly AgentId[],
): Promise<Result> {
  const name = nameOf(item, agents);
  if (!name) return kept("not a name the sweep removes");
  // A new removal would write over its list of the files still to move back.
  const record =
    item.path === null ? null : removalRecord(item.folder, item.path);
  if (record !== null) {
    return kept(`an earlier removal is not undone yet, see ${record}`);
  }
  const remote = await recheckRemote(deps, item, dir, agents);
  if ("keep" in remote) return kept(remote.keep);
  // Before the last reads, so that nothing slow comes between them and a change.
  const saved = await saveDeleted(deps, item, dir);
  const release = markRemoving(
    item.folder,
    item.path === null ? undefined : { repo: dir, path: item.path },
  );
  try {
    const check = await recheckLocal(deps, item, name, dir, remote.times);
    if ("keep" in check) return kept(check.keep);
    const result: Result = { action: "removed", reason: item.reason };
    const deleted: NonNullable<Result["deleted"]> = {};
    if (item.path !== null) {
      const aside =
        check.aside.length > 0
          ? await moveAside(
              deps.filesDir,
              item.folder,
              item.path,
              check.aside,
              release.moving,
            )
          : null;
      /** When not all can go back, the marker stays and the report says where. */
      const putBack = (result: Result): Result => {
        if (!aside || aside.undo()) return result;
        release.keep();
        const reason = `${result.reason}; not all files could be moved back, the rest are in ${aside.to}`;
        return { ...result, reason, movedTo: aside.to };
      };
      if (aside?.failed) return putBack(kept(message(aside.failed.error)));
      try {
        // Refuses changes, untracked files, locks and submodules.
        const limit = deps.removeTimeoutMs ?? REMOVE_TIMEOUT_MS;
        await git(dir, ["worktree", "remove", item.path], "", limit);
      } catch (error) {
        const left = await afterFailedRemoval(dir, item.path, error);
        if (!left.intact) {
          // The next sweep or turn restores the folder and moves the files back.
          if (left.retry) release.keep();
          const where = aside && { movedTo: aside.to };
          return { ...kept(left.reason), ...where, saved };
        }
        return putBack(kept(left.reason));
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
    return { ...result, deleted, saved };
  } finally {
    release();
  }
}
