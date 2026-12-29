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
  KEPT_TASK,
  outcomeOf,
  type SweepItem,
  type SweepPlan,
  type SweepStore,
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

/**
 * Why the item must stay after all, or what of `runs/` to move first. The slow
 * remote reads come first, so the local ones are fresh when the folder goes.
 */
async function recheck(
  deps: ApplyDeps,
  item: SweepItem,
  name: InstanceName,
  dir: string,
): Promise<{ keep: string } | { runs: string[] }> {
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
  const times = await commitTimes(dir, shas);

  const repo = await readRepo(dir);
  const index = repo.worktrees.findIndex((w) => w.path === item.path);
  const entry = repo.worktrees[index];
  if (item.path !== null && (!entry || index === 0)) {
    return { keep: "the worktree changed since the plan" };
  }
  const elsewhere = repo.worktrees.find(
    (w) => w.branch === name.branch && w.path !== item.path,
  );
  if (elsewhere) {
    return { keep: `${name.branch} is checked out in ${elsewhere.path}` };
  }
  if (item.branch) {
    const current = repo.branches.find((b) => b.name === name.branch);
    if (current?.sha !== item.branch.sha) {
      return { keep: "the branch moved since the plan" };
    }
  }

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

  // Last, with nothing awaited between it and the first change.
  const lastWrite = Math.max(
    diskTime(dir, item.path, name.branch),
    ...times.values(),
  );
  const held = holds(deps.store, deps.now?.() ?? Date.now())(name, lastWrite);
  if (held !== null) return { keep: `held: ${held}` };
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
  const release = markRemoving(item.folder);
  try {
    const check = await recheck(deps, item, name, dir);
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

async function applyItem(
  deps: ApplyDeps,
  item: SweepItem,
  removals: Map<string, number>,
): Promise<Result[]> {
  const { repo } = item;
  try {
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
    for (const result of await applyItem(deps, item, removals)) {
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
