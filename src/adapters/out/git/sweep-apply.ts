// The only part of the worktree and branch sweep that changes things
// (docs/plan/worktree-sweep/spec.md): it removes, pushes and opens PRs. What
// the plan read is read again right before each change; any doubt or error
// keeps the item, with the reason.
import { accessSync, constants, existsSync } from "node:fs";
import { appendFile, mkdir, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import {
  folderBlockers,
  KEPT_TASK,
  movedAside,
} from "../../../core/worktree/domain/model/folder-blockers.ts";
import {
  agentbusBranch,
  type InstanceName,
  parseWorktreeFolder,
  pushBranch,
  SWEEP_BRANCH_PREFIX,
} from "../../../core/worktree/domain/model/instance-name.ts";
import { sameRepo } from "../../../core/worktree/domain/model/push-scan.ts";
import type {
  LocalRepo,
  RemoteFacts,
  WorktreeState,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import {
  MAX_OPEN_SWEEP_PRS,
  ownBranches,
  type SweepItem,
  type SweepPlan,
  type SweepTip,
  workspaceBranches,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import { outcomeOf } from "../../../core/worktree/domain/model/tip-outcome.ts";
import { CheckKeptAfterTimeoutQuery } from "../../../core/worktree/queries/check-kept-after-timeout/check-kept-after-timeout.query.ts";
import { FindWorktreeHoldQuery } from "../../../core/worktree/queries/find-worktree-hold/find-worktree-hold.query.ts";
import {
  CutShort,
  commitTimes,
  type Gh,
  git,
  readRemote,
  readRepo,
  readTips,
  readWorktree,
  repoOf,
  unpublishedCommits,
} from "./sweep-facts.ts";
import {
  diskTime,
  huntCheck,
  pullRequestFor,
  type SweepStore,
  scannedPush,
} from "./sweep-plan.ts";
import { markRemoving } from "./worktree.ts";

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
};

export type SweepReport = {
  sweep: string;
  entries: SweepEntry[];
  totals: Record<SweepAction, number>;
};

type Result = Omit<SweepEntry, "sweep" | "at" | "repo" | "folder">;

const MAX_REMOVALS = 100;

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
  const now = deps.now?.() ?? Date.now();
  const holdOf = deps.store.findWorktreeHold.execute(
    new FindWorktreeHoldQuery(now),
  );
  const held = holdOf(name, lastWrite);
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
    ...(deps.store.checkKeptAfterTimeout.execute(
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
async function removeItem(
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
): Promise<Result[]> {
  const { repo } = item;
  try {
    const tips = item.tips.filter(publishable);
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
      if (count >= MAX_REMOVALS) {
        const reason = `over the limit of ${MAX_REMOVALS} removals in one sweep`;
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
  };
  // Nothing is changed when what was done cannot be written down.
  await mkdir(dirname(deps.reportPath), { recursive: true });
  await appendFile(deps.reportPath, "");

  const removals = new Map<string, number>();
  for (const item of plan.items) {
    // The holds are sync database reads, and a kept item awaits nothing else.
    await yieldToEvents();
    if (deps.signal?.aborted) break;
    const results = await applyItem(deps, item, plan, removals);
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
  return report;
}
