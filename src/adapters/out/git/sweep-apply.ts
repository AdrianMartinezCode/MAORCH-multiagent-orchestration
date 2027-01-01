// The only part of the worktree and branch sweep that changes things
// (docs/plan/worktree-sweep/spec.md): it removes, pushes and opens PRs. What
// the plan read is read again right before each change; any doubt or error
// keeps the item, with the reason.
import { accessSync, constants, existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import {
  agentbusBranch,
  type InstanceName,
  parseWorktreeFolder,
  pushBranch,
  SWEEP_BRANCH_PREFIX,
  sameRepo,
} from "../../../core/domain/worktree-sweep.ts";
import { keptAfterTimeout } from "../claude/instances.ts";
import {
  branchesInOperations,
  CutShort,
  commitTimes,
  type Gh,
  git,
  type LocalRepo,
  type RemoteFacts,
  readRemote,
  readRepo,
  readTips,
  readWorktree,
  repoOf,
  unpublishedCommits,
  type WorktreeState,
} from "./sweep-facts.ts";
import { type ProcessScan, readProcesses, whyInUse } from "./sweep-in-use.ts";
import { lockSweep } from "./sweep-lock.ts";
import {
  diskTime,
  folderBlockers,
  holds,
  huntCheck,
  KEPT_TASK,
  MAX_OPEN_SWEEP_PRS,
  MISSING_FOLDER,
  movedAside,
  outcomeOf,
  ownBranches,
  pullRequestFor,
  recentIn,
  type SweepItem,
  type SweepPlan,
  type SweepStore,
  type SweepTip,
  scannedPush,
  workspaceBranches,
} from "./sweep-plan.ts";
import { expireSaved, type SavedCommit, saveCommit } from "./sweep-saved.ts";
import {
  type Move,
  markRemoving,
  moveBack,
  removalRecord,
} from "./worktree.ts";

export type ApplyDeps = {
  store: SweepStore;
  gh: Gh;
  /** Where `runs/` and `data/browser/` go: `<filesDir>/<folder>/`. */
  filesDir: string;
  /** The JSON-lines report, appended to. */
  reportPath: string;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: the item at hand is finished at most, and nothing further changes. */
  signal?: AbortSignal;
  /** The limit of one `git worktree remove`; `REMOVE_TIMEOUT_MS` when not given. */
  removeTimeoutMs?: number;
  /** The processes that may use a folder; the machine's when not given. */
  readProcesses?: () => Promise<ProcessScan>;
};

/** A large folder takes minutes to delete, and a kill leaves it half removed. */
export const REMOVE_TIMEOUT_MS = 600_000;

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

type Result = Omit<SweepEntry, "sweep" | "at" | "repo" | "folder">;

const MAX_REMOVALS = 100;
/** The first sweep of a repo takes few, so that a wrong rule costs little. */
const FIRST_REMOVALS = 10;

/** Every line of the report at `path`; none when there is no report. */
export async function reportEntries(path: string): Promise<SweepEntry[]> {
  const text = await readFile(path, "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    },
  );
  return text.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line) as SweepEntry];
    } catch {
      // The empty last line, or one a killed process left half written.
      return [];
    }
  });
}

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const kept = (reason: string): Result => ({ action: "kept", reason });

/** The name of an item: of its folder, or of a loose branch with none. */
const nameOf = (item: SweepItem, agents: readonly AgentId[]) =>
  parseWorktreeFolder(item.folder) ??
  (item.branch && agentbusBranch(item.branch.name, agents));

/** How the repo no longer is as the plan saw it for this item, or null. */
function changedSince(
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
function heldNow(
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
  const held = holds(deps.store, deps.now?.() ?? Date.now())(name, lastWrite);
  return held === null ? null : `held: ${held}`;
}

/**
 * Reads which other items have commits that a push of `sha` would publish too.
 * The returned check says why one of them is held now, or null; like `heldNow`,
 * it awaits nothing.
 */
async function othersHeld(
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
    ...(keptAfterTimeout(deps.store, name.thread) ? [KEPT_TASK] : []),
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
    const link = join(path, ".git");
    // `repair` rewrites the file and still exits 1, saying it could not read it.
    const repair = existsSync(link)
      ? ""
      : await git(dir, ["worktree", "repair", path]).catch(message);
    // Without its own `.git`, git would read the repository around it.
    if (!existsSync(link)) return half(`has no .git file (${repair})`, true);
    // Creates the files that are missing, and writes over none.
    try {
      await git(path, ["checkout-index", "--all", "--quiet"]);
    } catch (failed) {
      // It also fails on a file that is there with other content, which stays.
      if ((await git(path, ["ls-files", "--deleted"])) !== "") throw failed;
    }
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
async function removeItem(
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
async function publish(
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
  const hunted = await huntCheck(deps.store, local, remote)(name, sha);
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

const publishable = ({ outcome }: SweepTip) =>
  outcome.action === "push-pr" || outcome.action === "open-pr";

/** What happens to one item; an item is never pushed and removed in one sweep. */
async function applyItem(
  deps: ApplyDeps,
  item: SweepItem,
  plan: SweepPlan,
  removals: Map<string, number>,
  swept: ReadonlySet<string>,
  locks: Map<string, () => void>,
): Promise<Result[]> {
  const { repo } = item;
  try {
    const tips = item.tips.filter(publishable);
    const changes = tips.length > 0 || item.action === "remove";
    if (changes && repo !== null && !locks.has(repo)) {
      const release = lockSweep(repo);
      if (!release) {
        return [kept("another sweep is at work in this repository")];
      }
      locks.set(repo, release);
    }
    if (tips.length > 0 && repo !== null) {
      const results: Result[] = [];
      for (const { sha } of tips) {
        const result = await publish(deps, item, sha, repo, plan).catch(
          (error): Result => kept(message(error)),
        );
        // A stopped sweep says nothing about the commit.
        const failed = result.action === "kept" && !deps.signal?.aborted;
        results.push({ ...result, sha, ...(failed && { noPr: true }) });
      }
      return results;
    }
    if (item.action === "remove" && repo !== null) {
      const count = removals.get(repo) ?? 0;
      const first = !swept.has(repo);
      const limit = first ? FIRST_REMOVALS : MAX_REMOVALS;
      if (count >= limit) {
        const which = first ? "this repository's first sweep" : "one sweep";
        const reason = `over the limit of ${limit} removals in ${which}`;
        return [{ action: "waiting", reason }];
      }
      const result = await removeItem(deps, item, repo, plan.agents);
      if (result.action === "removed") removals.set(repo, count + 1);
      return [result];
    }
    const action = item.action === "wait" ? "waiting" : "kept";
    return [{ action, reason: item.reason }];
  } catch (error) {
    return [kept(message(error))];
  }
}

/** Does what the plan says, checking everything again first. */
export async function applySweep(
  deps: ApplyDeps,
  plan: SweepPlan,
): Promise<SweepReport> {
  const time = () => new Date(deps.now?.() ?? Date.now()).toISOString();
  const report: SweepReport = {
    sweep: time(),
    entries: [],
    totals: { removed: 0, "pr-opened": 0, kept: 0, waiting: 0 },
    unreadProcesses: plan.unreadProcesses,
  };
  // Nothing is changed when what was done cannot be written down.
  await mkdir(dirname(deps.reportPath), { recursive: true });
  await appendFile(deps.reportPath, "");

  const earlier = await reportEntries(deps.reportPath);
  // Only a removal ends a repo's first sweep: then there is one to look at.
  const swept = new Set(
    earlier.flatMap((e) => (e.action === "removed" ? (e.repo ?? []) : [])),
  );
  const removals = new Map<string, number>();
  // Each repository's, from its first change to the end of the sweep.
  const locks = new Map<string, () => void>();
  try {
    for (const item of plan.items) {
      // The holds are sync database reads, and a kept item awaits nothing else.
      await yieldToEvents();
      if (deps.signal?.aborted) break;
      const results = await applyItem(deps, item, plan, removals, swept, locks);
      for (const result of results) {
        const entry: SweepEntry = {
          sweep: report.sweep,
          at: time(),
          repo: item.repo,
          folder: item.folder,
          ...result,
        };
        report.entries.push(entry);
        report.totals[entry.action]++;
        await appendFile(deps.reportPath, `${JSON.stringify(entry)}\n`);
      }
    }
  } finally {
    for (const release of locks.values()) release();
  }
  for (const repo of plan.knownRepos) {
    if (deps.signal?.aborted) break;
    // A repo whose refs cannot be read or deleted keeps them.
    await expireSaved(repo, deps.now?.() ?? Date.now()).catch(() => {});
  }
  return report;
}
