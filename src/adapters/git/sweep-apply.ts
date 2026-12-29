// The only part of the worktree and branch sweep that changes things
// (docs/plan/worktree-sweep/spec.md): it removes, pushes and opens PRs. What
// the plan read is read again right before each change; any doubt or error
// keeps the item, with the reason.
import { existsSync } from "node:fs";
import { appendFile, mkdir, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import {
  type InstanceName,
  parseAgentBranch,
  parseWorktreeFolder,
  prText,
  pushBranch,
  SWEEP_BRANCH_PREFIX,
  sameRepo,
  scanPublished,
} from "../../core/domain/worktree-sweep.ts";
import { keptAfterTimeout } from "../claude/instances.ts";
import {
  commitTimes,
  type Gh,
  git,
  type LocalRepo,
  readRemote,
  readRepo,
  readTips,
  readWorktree,
  repoOf,
  type WorktreeState,
} from "./sweep-facts.ts";
import {
  diskTime,
  folderBlockers,
  holds,
  huntCheck,
  KEPT_TASK,
  MAX_OPEN_SWEEP_PRS,
  outcomeOf,
  pushTarget,
  type SweepItem,
  type SweepPlan,
  type SweepStore,
  type SweepTip,
  scannedPush,
} from "./sweep-plan.ts";
import { markRemoving } from "./worktree.ts";

export type ApplyDeps = {
  store: SweepStore;
  gh: Gh;
  /** Where an untracked `runs/` goes: `<filesDir>/<folder>/`. */
  filesDir: string;
  /** The JSON-lines report, appended to. */
  reportPath: string;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: the item at hand is finished at most, and nothing further changes. */
  signal?: AbortSignal;
};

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
  deleted?: {
    worktree?: { path: string; head: string | null };
    branch?: { name: string; sha: string };
  };
  /** Where `runs/` was moved. */
  movedTo?: string;
};

export type SweepReport = {
  sweep: string;
  entries: SweepEntry[];
  totals: Record<SweepAction, number>;
};

type Result = Omit<SweepEntry, "sweep" | "at" | "repo" | "folder">;

const MAX_REMOVALS = 100;
const RUNS = "runs/";

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const kept = (reason: string): Result => ({ action: "kept", reason });

/** The human's own branches, whose holding a commit keeps it. */
const ownBranches = (repo: LocalRepo) =>
  repo.branches.filter((b) => !parseAgentBranch(b.name));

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
 * Why the remote no longer lets the item go, or when its commits were made.
 * These slow reads come first, before the folder is marked as being removed,
 * so that a turn can still take it meanwhile.
 */
async function recheckRemote(
  deps: ApplyDeps,
  item: SweepItem,
  dir: string,
): Promise<{ keep: string } | { times: Map<string, number> }> {
  if (item.tips.length === 0) return { keep: "no commit could be read" };
  const remote = await readRemote(dir, { gh: deps.gh, fetch: true });
  const shas = item.tips.map((tip) => tip.sha);
  const reads = await readTips(
    dir,
    remote,
    shas,
    ownBranches(await readRepo(dir)),
  );
  for (const sha of shas) {
    const outcome = outcomeOf(reads.get(sha), remote, true, false);
    if (outcome.action !== "remove") return { keep: outcome.reason };
  }
  return { times: await commitTimes(dir, shas) };
}

/**
 * Why the item must stay after all, or what of `runs/` to move first. All local,
 * so the reads are fresh when the folder goes.
 */
async function recheckLocal(
  deps: ApplyDeps,
  item: SweepItem,
  name: InstanceName,
  dir: string,
  times: Map<string, number>,
): Promise<{ keep: string } | { runs: string[] }> {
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
    ...(keptAfterTimeout(deps.store, name.thread) ? [KEPT_TASK] : []),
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
    runs: [...(status?.untracked ?? []), ...(status?.ignored ?? [])].filter(
      (p) => p.startsWith(RUNS),
    ),
  };
}

/**
 * Moves the entries of an untracked `runs/` to a folder of their own under
 * `filesDir`, never over what an earlier sweep moved there. Returns the folder
 * and a way back.
 */
async function moveRuns(
  filesDir: string,
  folder: string,
  path: string,
  entries: readonly string[],
): Promise<{ to: string; undo: () => Promise<void> }> {
  let to = join(filesDir, folder);
  for (let n = 2; existsSync(join(to, "runs")); n++) {
    to = join(filesDir, `${folder}-${n}`);
  }
  const moved: [string, string][] = [];
  const undo = async () => {
    for (const [from, at] of moved.reverse()) await rename(at, from);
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
 * Removes the worktree, without `--force`, then the branch if it has not
 * moved. `ensureWorktree` refuses the folder meanwhile.
 */
async function removeItem(
  deps: ApplyDeps,
  item: SweepItem,
  dir: string,
): Promise<Result> {
  const name = parseWorktreeFolder(item.folder);
  if (!name) return kept("not a name the sweep removes");
  const remote = await recheckRemote(deps, item, dir);
  if ("keep" in remote) return kept(remote.keep);
  const release = markRemoving(item.folder);
  try {
    const check = await recheckLocal(deps, item, name, dir, remote.times);
    if ("keep" in check) return kept(check.keep);
    const result: Result = { action: "removed", reason: item.reason };
    const deleted: NonNullable<Result["deleted"]> = {};
    if (item.path !== null) {
      const runs =
        check.runs.length > 0
          ? await moveRuns(deps.filesDir, item.folder, item.path, check.runs)
          : null;
      try {
        // Refuses changes, untracked files, locks and submodules.
        await git(dir, ["worktree", "remove", item.path]);
      } catch (error) {
        await runs?.undo();
        throw error;
      }
      if (runs) result.movedTo = runs.to;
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
  knownRepos: readonly string[],
): Promise<Result> {
  const name = parseWorktreeFolder(item.folder);
  if (!name) return kept("not a name the sweep pushes");
  const remote = await readRemote(dir, { gh: deps.gh, fetch: true });
  if ("unknown" in remote.prs) {
    return kept(`pull requests could not be listed: ${remote.prs.unknown}`);
  }
  const local = await readRepo(dir);
  const reads = await readTips(dir, remote, [sha], ownBranches(local));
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
  const commits = await git(dir, [
    "rev-list",
    "--count",
    `${remote.defaultSha}..${sha}`,
  ]);
  const subject = await git(dir, [
    "log",
    "-1",
    "--no-show-signature",
    "--format=%s",
    sha,
  ]);
  const text = prText({
    agent: name.agent,
    thread: name.thread,
    commits: Number(commits),
    subject: subject.trim(),
  });
  // Also for `open-pr`, which `scannedPush` does not see.
  const unsafe = scanPublished(
    { ...name, title: text.title },
    await pushTarget(dir, remote, knownRepos),
  );
  if (unsafe !== null) return kept(unsafe);
  const branch = pushBranch(name.thread, sha);
  const times = await commitTimes(dir, [sha]);
  // `pushurl` or `pushInsteadOf` can send a push to a repo nothing was checked on.
  const pushUrls = (
    await git(dir, ["remote", "get-url", "--push", "--all", "origin"])
  )
    .trim()
    .split("\n");
  if (pushUrls.length !== 1 || !sameRepo(pushUrls[0] ?? "", remote.url)) {
    return kept("origin pushes to another place than it fetches from");
  }

  const changed = changedSince(await readRepo(dir), item, name);
  if (changed !== null) return kept(changed);
  const held = heldNow(deps, item, name, dir, times);
  if (held !== null) return kept(held);
  await git(dir, [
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
  knownRepos: readonly string[],
  removals: Map<string, number>,
): Promise<Result[]> {
  const { repo } = item;
  try {
    const tips = item.tips.filter(publishable);
    if (tips.length > 0 && repo !== null) {
      const results: Result[] = [];
      for (const { sha } of tips) {
        results.push(
          await publish(deps, item, sha, repo, knownRepos).catch((error) => ({
            ...kept(message(error)),
            sha,
          })),
        );
      }
      return results;
    }
    if (item.action === "remove" && repo !== null) {
      const count = removals.get(repo) ?? 0;
      if (count >= MAX_REMOVALS) {
        const reason = `over the limit of ${MAX_REMOVALS} removals in one sweep`;
        return [{ action: "waiting", reason }];
      }
      const result = await removeItem(deps, item, repo);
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
    const results = await applyItem(deps, item, plan.knownRepos, removals);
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
