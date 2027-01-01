// The plan of the worktree and branch sweep (docs/plan/worktree-sweep/spec.md):
// which repos, which items, what holds them and what may happen to each. It only
// reads; `sweep-apply.ts` is what changes things. Every git and gh process is
// async and runs one at a time, so a server can plan hundreds of worktrees.
import { existsSync } from "node:fs";
import { readdir, realpath } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import { ListRecentTasksQuery } from "../../../core/task/queries/list-recent-tasks/list-recent-tasks.query.ts";
import { movedAside } from "../../../core/worktree/domain/model/folder-blockers.ts";
import { parseWorktreeFolder } from "../../../core/worktree/domain/model/instance-name.ts";
import type {
  LocalRepo,
  RemoteFacts,
  TipRead,
} from "../../../core/worktree/domain/model/repo-facts.ts";
import {
  attemptKey,
  oneRequestPerCommit,
  ownBranches,
  type SweepItem,
  type SweepPlan,
  type SweepRepo,
  type SweepTip,
  sayWhyHolderStays,
  shasOf,
  summarize,
  workspaceBranches,
} from "../../../core/worktree/domain/model/sweep-plan.ts";
import { outcomeOf } from "../../../core/worktree/domain/model/tip-outcome.ts";
import type { HoldOf } from "../../../core/worktree/domain/model/worktree-hold.ts";
import { FindWorktreeHoldQuery } from "../../../core/worktree/queries/find-worktree-hold/find-worktree-hold.query.ts";
import { type Gh, message } from "./sweep-exec.ts";
import { type ProcessScan, readProcesses } from "./sweep-in-use.ts";
import { diskTime, findItems, heldCommits } from "./sweep-items.ts";
import {
  commitTimes,
  presentCommits,
  readRepo,
  repoOf,
} from "./sweep-local-facts.ts";
import type { SweepPorts } from "./sweep-ports.ts";
import { huntCheck, pullRequestFor, scannedPush } from "./sweep-publication.ts";
import { readRemote } from "./sweep-remote-facts.ts";
import { readTips } from "./sweep-tip-facts.ts";

export type SweepDeps = SweepPorts & {
  /** Every agent's spec, read again on each call. */
  specs: () => readonly AgentSpec[];
  worktreesDir: string;
  gh: Gh;
  /** Bring missing objects from `origin`; false for a dry run. */
  fetch: boolean;
  /** Epoch ms; the clock of the grace periods. */
  now?: () => number;
  /** Aborted: the plan is given up, with the signal's error. */
  signal?: AbortSignal;
  /** When a commit was last tried and got no PR, ISO, by `attemptKey`. */
  noPr?: ReadonlyMap<string, string>;
  /** The processes that may use a folder; the machine's when not given. */
  readProcesses?: () => Promise<ProcessScan>;
};

const ALL = 1_000_000_000;
const EVAL_WORKSPACES = `${sep}evals${sep}workspaces${sep}`;

async function planRepo(
  deps: SweepDeps,
  repo: LocalRepo,
  root: string,
  folderRepo: ReadonlyMap<string, string>,
  knownRepos: readonly string[],
  holdOf: HoldOf,
  agents: readonly AgentId[],
  processes: ProcessScan,
): Promise<{ repo: SweepRepo; items: SweepItem[] }> {
  const { commonDir } = repo;
  const { instances, statics } = await findItems(
    deps,
    repo,
    root,
    folderRepo,
    agents,
    processes,
  );
  const summary: SweepRepo = {
    commonDir,
    error: null,
    url: null,
    defaultBranch: null,
    defaultSha: null,
    evalTrials: repo.worktrees.filter((w) => w.path.includes(EVAL_WORKSPACES))
      .length,
  };

  let remote: RemoteFacts | null = null;
  let reads = new Map<string, TipRead>();
  let defaultMissing = false;
  // A push planned without them may turn out to be on the remote already.
  let unreadBranches = 0;
  let times = new Map<string, number>();
  if (instances.length > 0) {
    try {
      remote = await readRemote(commonDir, { gh: deps.gh, fetch: deps.fetch });
      const tips = instances.flatMap(shasOf);
      reads = await readTips(
        commonDir,
        remote,
        tips,
        ownBranches(repo, agents),
      );
      const present = await presentCommits(commonDir, [
        ...tips,
        ...remote.refs.map((r) => r.sha),
      ]);
      defaultMissing = !present.has(remote.defaultSha);
      times = await commitTimes(
        commonDir,
        tips.filter((sha) => present.has(sha)),
      );
      unreadBranches = remote.refs.filter(
        (r) => r.name.startsWith("refs/heads/") && !present.has(r.sha),
      ).length;
      summary.url = remote.url;
      summary.defaultBranch = remote.defaultBranch;
      summary.defaultSha = remote.defaultSha;
    } catch (error) {
      summary.error = `origin cannot be read: ${message(error)}`;
    }
  }

  const hunted = remote ? huntCheck(deps.findHuntOrigin, repo, remote) : null;
  const items: SweepItem[] = [];
  for (const found of instances) {
    // The holds are sync database reads, and branch-only items await nothing.
    await yieldToEvents();
    deps.signal?.throwIfAborted();
    const shas = shasOf(found);
    const lastWrite = Math.max(
      diskTime(commonDir, found.path, found.name.branch),
      ...shas.map((sha) => times.get(sha) ?? 0),
    );
    const held = holdOf(found.name, lastWrite);
    const stop = held !== null ? `held: ${held}` : found.refusal;
    const tips: SweepTip[] = [];
    for (const sha of shas) {
      let tip: SweepTip = {
        sha,
        outcome:
          stop !== null
            ? { action: "keep", reason: stop }
            : remote
              ? outcomeOf(reads.get(sha), remote, deps.fetch, defaultMissing)
              : { action: "keep", reason: summary.error ?? "origin not read" },
      };
      const { action } = tip.outcome;
      if (hunted && (action === "push-pr" || action === "open-pr")) {
        const why = await hunted(found.name, sha).catch(message);
        if (why !== null) tip.outcome = { action: "keep", reason: why };
      }
      if (remote && tip.outcome.action === "push-pr") {
        tip = await scannedPush(commonDir, remote, tip, found.name, knownRepos);
        if (tip.push && unreadBranches > 0) {
          tip.outcome = {
            action: "push-pr",
            reason: `on no remote branch in this clone, which misses ${unreadBranches} live ones: a fetch may change this`,
          };
        }
      }
      // Decided before the slots are counted: what may not be named takes none.
      const next = tip.outcome.action;
      if (remote && (next === "push-pr" || next === "open-pr")) {
        const text = await pullRequestFor(
          commonDir,
          remote,
          sha,
          found.name,
          knownRepos,
        ).catch((error) => ({ keep: message(error) }));
        if ("keep" in text) {
          tip = { sha, outcome: { action: "keep", reason: text.keep } };
        }
      }
      tips.push(tip);
    }
    items.push({
      repo: commonDir,
      folder: found.name.folder,
      kind: "instance",
      path: found.path,
      head: found.head,
      branch: found.branch,
      tips,
      ...(stop !== null
        ? { action: "keep" as const, reason: stop }
        : summarize(found, tips)),
      held,
      moveRuns: [
        ...(found.status?.untracked ?? []),
        ...(found.status?.ignored ?? []),
      ].some(movedAside),
    });
  }
  items.sort((a, b) => a.folder.localeCompare(b.folder));
  if (remote) {
    const triedAt = (folder: string, sha: string) =>
      deps.noPr?.get(attemptKey(commonDir, folder, sha)) ?? "";
    const heldInside = await heldCommits(
      commonDir,
      remote,
      items,
      workspaceBranches(repo, agents, [...items, ...statics]),
    );
    oneRequestPerCommit(items, instances, remote, triedAt, heldInside);
    sayWhyHolderStays(items, instances);
  }
  return { repo: summary, items: [...items, ...statics] };
}

/** The folders directly in the worktrees folder; none when it does not exist. */
async function foldersIn(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.flatMap((e) => (e.isDirectory() ? [e.name] : [])).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/** The repos of every worktree folder, of stored tasks and of agents. */
export async function findRepos(
  deps: Pick<
    SweepDeps,
    "listRecentTasks" | "specs" | "worktreesDir" | "signal"
  >,
) {
  const root = await realpath(deps.worktreesDir).catch(() =>
    resolve(deps.worktreesDir),
  );
  const folders = await foldersIn(root);
  const folderRepo = new Map<string, string>();
  const unreadable = new Map<string, string>();
  for (const folder of folders) {
    deps.signal?.throwIfAborted();
    // Without its own `.git`, git would read the repository around it.
    if (!existsSync(join(root, folder, ".git"))) {
      unreadable.set(folder, "the folder is not a git worktree");
      continue;
    }
    try {
      folderRepo.set(folder, await repoOf(join(root, folder)));
    } catch (error) {
      unreadable.set(folder, `the worktree cannot be read: ${message(error)}`);
    }
  }
  const workspaces = new Set(
    [
      ...deps.specs().map((spec) => spec.workspace),
      ...deps.listRecentTasks
        .execute(new ListRecentTasksQuery(ALL))
        .map((task) => task.workspace),
    ].filter((dir) => dir !== undefined && dir !== null),
  ) as Set<string>;
  const repos = new Set(folderRepo.values());
  for (const dir of workspaces) {
    if (!existsSync(dir)) continue;
    try {
      repos.add(await repoOf(dir));
    } catch {
      // Not a repository: nothing of ours can be there.
    }
  }
  const knownRepos = [...repos].sort();
  return { root, folders, folderRepo, unreadable, knownRepos };
}

/** What the sweep would do now. Changes nothing but, with `fetch`, adds objects. */
export async function planSweep(deps: SweepDeps): Promise<SweepPlan> {
  const now = deps.now?.() ?? Date.now();
  const found = await findRepos(deps);
  const { root, folders, folderRepo, unreadable, knownRepos } = found;
  const holdOf = deps.findWorktreeHold.execute(new FindWorktreeHoldQuery(now));
  const agents = deps.specs().map((spec) => spec.id);
  const plan: SweepPlan = {
    repos: [],
    items: [],
    totals: { remove: 0, "open-pr": 0, "push-pr": 0, wait: 0, keep: 0 },
    knownRepos,
    agents,
    unreadProcesses: 0,
  };
  // One reading for the whole plan; every removal reads again.
  const processes = await (deps.readProcesses ?? readProcesses)();
  if (!("unknown" in processes)) plan.unreadProcesses = processes.unread ?? 0;
  for (const commonDir of knownRepos) {
    deps.signal?.throwIfAborted();
    try {
      const planned = await planRepo(
        deps,
        await readRepo(commonDir),
        root,
        folderRepo,
        knownRepos,
        holdOf,
        agents,
        processes,
      );
      plan.items.push(...planned.items);
      if (planned.items.length > 0 || planned.repo.evalTrials > 0) {
        plan.repos.push(planned.repo);
      }
    } catch (error) {
      plan.repos.push({
        commonDir,
        error: `the repository cannot be read: ${message(error)}`,
        url: null,
        defaultBranch: null,
        defaultSha: null,
        evalTrials: 0,
      });
    }
  }

  // A folder named like ours that no repository claims is still listed.
  const listed = new Set(plan.items.map((i) => i.path && basename(i.path)));
  for (const folder of folders) {
    if (listed.has(folder) || !parseWorktreeFolder(folder)) continue;
    plan.items.push({
      repo: null,
      folder,
      kind: "instance",
      path: join(root, folder),
      head: null,
      branch: null,
      tips: [],
      action: "keep",
      reason:
        unreadable.get(folder) ?? "its repository does not list this worktree",
      held: null,
      moveRuns: false,
    });
  }
  deps.signal?.throwIfAborted();
  for (const item of plan.items) plan.totals[item.action]++;
  return plan;
}
