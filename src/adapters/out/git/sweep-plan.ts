// The plan of the worktree and branch sweep (docs/plan/worktree-sweep/spec.md):
// which repos, which items, what holds them and what may happen to each. It only
// reads; `sweep-apply.ts` is what changes things. Every git and gh process is
// async and runs one at a time, so a server can plan hundreds of worktrees.
import { existsSync, readFileSync, statSync } from "node:fs";
import { readdir, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { setImmediate as yieldToEvents } from "node:timers/promises";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import {
  agentbusBranch,
  fromBugHunt,
  type InstanceName,
  inAgentNamespace,
  type Outcome,
  type PushTarget,
  parseAgentBranch,
  parseWorktreeFolder,
  prText,
  pushBranch,
  SWEEP_BRANCH_PREFIX,
  scanOutgoing,
  scanPublished,
  tipOutcome,
} from "../../../core/domain/worktree-sweep.ts";
import type { ThreadReader } from "../../../core/message/ports/out/thread.reader.ts";
import { Task } from "../../../core/task/domain/model/task.ts";
import { FINAL_STATES } from "../../../core/task/domain/model/task-state.ts";
import type { Repositories } from "../../../ports/store/store.ts";
import { keptAfterTimeout } from "../claude/instances.ts";
import {
  type Branch,
  commitTimes,
  type Gh,
  git,
  type LocalRepo,
  notOnDefault,
  otherRepoNames,
  outgoingCommits,
  presentCommits,
  type RemoteFacts,
  readRemote,
  readRepo,
  readTips,
  readWorktree,
  repoOf,
  type TipRead,
  unpublishedCommits,
  unpublishedNames,
  type WorktreeState,
} from "./sweep-facts.ts";
import { type ProcessScan, readProcesses, whyInUse } from "./sweep-in-use.ts";
import { recentChange } from "./sweep-recent.ts";

export type Action = Outcome["action"];

/** What the plan reads from the database. */
export type SweepStore = Pick<Repositories, "tasks"> &
  Pick<ThreadReader, "threadMessages">;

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

export type SweepDeps = {
  store: SweepStore;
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

/** Why a file that changed lately keeps the folder; one not there has none. */
export const recentIn = async (dir: string, now: number) =>
  existsSync(dir) ? recentChange(dir, now) : null;

export const attemptKey = (repo: string, folder: string, sha: string) =>
  [repo, folder, sha].join("\0");

const DAY_MS = 86_400_000;
const KNOWN_GRACE_DAYS = 3;
const UNKNOWN_GRACE_DAYS = 14;
export const MAX_OPEN_SWEEP_PRS = 5;
const ALL = 1_000_000_000;
const EVAL_CALLER = "evals:";
const EVAL_WORKSPACES = `${sep}evals${sep}workspaces${sep}`;
/**
 * Folders only a tool writes to. They ignore themselves, so git lists what is
 * in them one by one.
 */
const TOOL_CACHES = [
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
];
/** Ignored folders and files a build makes again. */
const REBUILDABLE = new Set([
  "node_modules",
  "dist",
  "build",
  "coverage",
  ".venv",
  ...TOOL_CACHES,
  ".cache",
  ".turbo",
  ".vite",
  ".eslintcache",
]);
/**
 * What is not in git but must outlive the folder: run reports, and the
 * screenshots of e2e runs. It is moved aside before the folder is removed.
 */
const MOVED_ASIDE = ["runs/", "data/browser/"];
export const movedAside = (path: string) =>
  MOVED_ASIDE.some((prefix) => path.startsWith(prefix));

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Anything below a tool cache, a rebuildable folder git ignores as a whole, or
 * a known cache file. A file listed on its own inside another such folder may
 * be anything, such as a `.env` in a tracked `build/`.
 */
const rebuildable = (path: string) =>
  // Nothing in `data/` is made again by a build.
  !path.startsWith("data/") &&
  (path
    .split("/")
    .slice(0, -1)
    .some((folder) => TOOL_CACHES.includes(folder)) ||
    (path.endsWith("/")
      ? REBUILDABLE.has(basename(path))
      : path.endsWith(".tsbuildinfo") || basename(path) === ".eslintcache"));

const some = (list: readonly string[]) =>
  list.length > 3
    ? `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`
    : list.join(", ");

/** An instance being planned: what was found, before any decision. */
type Found = {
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

const shasOf = (found: Pick<Found, "head" | "branch">) =>
  [
    ...new Set([found.head?.sha, found.branch?.sha].filter((sha) => !!sha)),
  ] as string[];

/** A task that timed out or stalled keeps its folder and branch. */
export const KEPT_TASK = "its task timed out or stalled";

/** Its HEAD reflog, own refs and unfinished work cannot be read then. */
export const MISSING_FOLDER =
  "the folder is missing (moved, or its drive is not mounted): git's record and the branch are kept";

/** What in the worktree keeps the folder, even when its commits are safe. */
export function folderBlockers(
  status: WorktreeState,
  locked: boolean,
): string[] {
  const untracked = status.untracked.filter((p) => !movedAside(p));
  const ignored = status.ignored.filter(
    (p) => !movedAside(p) && !rebuildable(p),
  );
  return [
    ...(locked ? ["the worktree is locked"] : []),
    ...status.own,
    ...(status.changed.length > 0
      ? [`uncommitted changes in ${some(status.changed)}`]
      : []),
    ...(untracked.length > 0 ? [`untracked files ${some(untracked)}`] : []),
    ...(ignored.length > 0 ? [`ignored files ${some(ignored)}`] : []),
  ];
}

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

/** The instance and static worktrees and `agent/` branches of one repo. */
async function findItems(
  deps: SweepDeps,
  repo: LocalRepo,
  root: string,
  folderRepo: ReadonlyMap<string, string>,
  agents: readonly AgentId[],
  processes: ProcessScan,
): Promise<{ instances: Found[]; statics: SweepItem[] }> {
  const registered = new Map(
    repo.worktrees.flatMap((w, index) =>
      dirname(w.path) === root
        ? [[basename(w.path), { ...w, main: index === 0 }] as const]
        : [],
    ),
  );
  const names = new Map<string, InstanceName>();
  const statics: SweepItem[] = [];
  for (const [folder, w] of registered) {
    const name = parseWorktreeFolder(folder);
    if (name) names.set(folder, name);
    else if (!folder.includes("@") && !w.main) {
      statics.push({
        repo: repo.commonDir,
        folder,
        kind: "static",
        path: w.path,
        head: { sha: w.head, branch: w.branch },
        branch: null,
        tips: [],
        action: "keep",
        reason: "a static agent's own worktree is reused",
        held: null,
        moveRuns: false,
      });
    }
  }
  const branches = new Map(repo.branches.map((b) => [b.name, b]));
  for (const b of repo.branches) {
    const name = agentbusBranch(b.name, agents);
    if (name) names.set(name.folder, name);
  }

  const instances: Found[] = [];
  for (const name of names.values()) {
    // A loose branch has no folder, also when one happens to share its name.
    const w = parseAgentBranch(name.branch)
      ? registered.get(name.folder)
      : undefined;
    const path = w?.path ?? null;
    let status: WorktreeState | null = null;
    let refusal: string | null = null;
    // Also for a branch with no worktree.
    const blockers = keptAfterTimeout(deps.store, name.thread)
      ? [KEPT_TASK]
      : [];
    if (w && path !== null) {
      const owner = folderRepo.get(name.folder);
      if (w.main) refusal = "the folder is a clone, not a worktree";
      else if (owner !== undefined && owner !== repo.commonDir) {
        refusal = "the folder now belongs to another repository";
      } else if (existsSync(path)) {
        try {
          status = await readWorktree(path);
          blockers.push(...folderBlockers(status, w.locked));
        } catch (error) {
          refusal = `the worktree cannot be read: ${message(error)}`;
        }
      } else {
        if (w.locked) blockers.push("the worktree is locked");
        blockers.push(MISSING_FOLDER);
      }
    }
    if (path !== null) {
      const live = [
        await whyInUse(processes, path),
        await recentIn(path, deps.now?.() ?? Date.now()),
      ];
      blockers.push(...live.filter((why) => why !== null));
    }
    const elsewhere = repo.worktrees.find(
      (other) => other.branch === name.branch && other.path !== path,
    );
    if (elsewhere) {
      refusal ??= `${name.branch} is checked out in ${elsewhere.path}`;
    }
    const branch = branches.get(name.branch);
    instances.push({
      name,
      path,
      head: status
        ? { sha: status.head, branch: status.branch }
        : w
          ? { sha: w.head, branch: w.branch }
          : null,
      branch: branch ? { name: branch.name, sha: branch.sha } : null,
      status,
      refusal,
      blockers,
    });
  }
  return { instances, statics };
}

const mtimeOf = (path: string) =>
  statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0;

/** The end of a reflog line before its message: `<email> <seconds> <zone>`. */
const REFLOG_TIME = /> (\d+) [+-]\d{4}$/;

/** The time of a reflog's last entry; the file's mtime when that cannot be read. */
function reflogTime(path: string): number {
  const written = mtimeOf(path);
  if (written === 0) return 0;
  try {
    const last = readFileSync(path, "utf8").trimEnd().split("\n").at(-1) ?? "";
    const time = REFLOG_TIME.exec(last.split("\t", 1)[0] ?? "")?.[1];
    return time ? Number(time) * 1000 : written;
  } catch {
    return written;
  }
}

/**
 * When the folder or its branch was last written to; 0 when neither is there.
 * The reflog counts by its last entry, not its mtime: `git reflog expire`, which
 * `git gc` runs, rewrites every reflog file.
 */
export function diskTime(
  commonDir: string,
  path: string | null,
  branch: string,
): number {
  return Math.max(
    path ? mtimeOf(path) : 0,
    reflogTime(join(commonDir, "logs", "refs", "heads", branch)),
    // Written with the branch also where git keeps no reflog.
    mtimeOf(join(commonDir, "refs", "heads", branch)),
  );
}

/** Every task of the tree a task is in, read once per tree. */
function taskTrees(store: SweepStore) {
  const trees = new Map<string, Task[]>();
  return (task: Task): Task[] => {
    const root = store.tasks.chain(task.id).at(-1) ?? task;
    let tree = trees.get(root.id);
    if (!tree) {
      const seen = new Map([[root.id, root]]);
      // A Map's iteration also visits what is added while it runs.
      for (const id of seen.keys()) {
        for (const child of store.tasks.children(id)) seen.set(child.id, child);
      }
      tree = [...seen.values()];
      trees.set(root.id, tree);
    }
    return tree;
  };
}

/**
 * Why the item's commits may be a bug hunt's, or null. An origin this database
 * does not know may be one.
 */
function huntOrigins(store: SweepStore) {
  const treeOf = taskTrees(store);
  return ({ agent, thread }: InstanceName): string | null => {
    const found = "its work is a bug hunt's";
    if (fromBugHunt({ agent, text: "" })) return found;
    const id = Task.idOf(thread);
    if (id) {
      const task = store.tasks.get(id);
      if (!task) return "its task is unknown, so it may be a bug hunt's";
      const hunt = treeOf(task).some((t) =>
        fromBugHunt({
          agent: t.agent,
          team: t.team,
          requestedBy: t.requestedBy,
          text: t.input,
        }),
      );
      return hunt ? found : null;
    }
    const messages = store.threadMessages(thread);
    if (messages.length === 0) {
      return "its thread is unknown, so it may be a bug hunt's";
    }
    const hunt = messages.some((m) =>
      fromBugHunt({ agent: m.from, team: m.team, text: m.body }),
    );
    return hunt ? found : null;
  };
}

/**
 * Why a commit must not be pushed or given a PR because of a bug hunt, or null.
 * A hunt's reproductions stay off a repository not confirmed private, also in
 * another item's commits that hold them.
 */
export function huntCheck(
  store: SweepStore,
  repo: LocalRepo,
  remote: RemoteFacts,
) {
  const originOf = huntOrigins(store);
  const kept = "kept off a repository not confirmed private";
  let hunted: Set<string> | undefined;

  const read = async (): Promise<Set<string>> => {
    const tips = repo.worktrees.flatMap((w) => {
      const name = parseWorktreeFolder(basename(w.path));
      return name && w.head && originOf(name) ? [w.head] : [];
    });
    for (const b of repo.branches) {
      const name = parseAgentBranch(b.name);
      // A loose branch has no task tree to show it is no hunt's.
      if (name ? originOf(name) : inAgentNamespace(b.name)) tips.push(b.sha);
    }
    return notOnDefault(repo.commonDir, remote, tips);
  };

  return async (name: InstanceName, sha: string): Promise<string | null> => {
    if (remote.isPrivate) return null;
    const why = originOf(name);
    if (why !== null) return `${why}: ${kept}`;
    hunted ??= await read();
    if (hunted.size === 0) return null;
    const shared = [
      ...(await notOnDefault(repo.commonDir, remote, [sha])),
    ].find((commit) => hunted?.has(commit));
    return shared
      ? `holds commit ${shared.slice(0, 7)}, which is or may be a bug hunt's: ${kept}`
      : null;
  };
}

/** Reads the holds of items; the whole tree of a task counts. */
export function holds(store: SweepStore, now: number) {
  const open = store.tasks.list({ allUnfinished: true, limit: 0 });
  const treeOf = taskTrees(store);

  /** Why nothing of the item may be pushed or removed, or null. */
  return (name: InstanceName, lastWrite: number): string | null => {
    const task = store.tasks.ofThread(name.thread);
    const tree = task ? treeOf(task) : [];
    const evals = tree.find((t) => t.requestedBy.startsWith(EVAL_CALLER));
    if (evals) return `its task tree was started by ${evals.requestedBy}`;
    const busy = tree.find((t) => !FINAL_STATES.includes(t.state));
    if (busy) return `task ${busy.id} in its tree is ${busy.state}`;
    const messages = store.threadMessages(name.thread);
    const waiting = messages.find(
      (m) => m.status === "queued" || m.status === "claimed",
    );
    if (waiting) return `a message in its thread is ${waiting.status}`;
    // Not as part of a longer name; the branch name ends with the folder's.
    const folder = name.folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const named = new RegExp(`(?<![\\w-])${folder}(?![\\w-])`);
    const naming = open.find((t) =>
      named.test(`${t.input}\n${t.workspace ?? ""}`),
    );
    if (naming) return `open task ${naming.id} names ${name.folder}`;
    // The last write counts for a known task too: a restored branch is new.
    const changed = Math.max(
      lastWrite,
      ...(task
        ? tree.map((t) => Date.parse(t.updatedAt))
        : messages.map((m) => Date.parse(m.createdAt))),
    );
    const days = task ? KNOWN_GRACE_DAYS : UNKNOWN_GRACE_DAYS;
    if (now - changed >= days * DAY_MS) return null;
    if (!task) {
      return `its task is unknown to this database and it changed less than ${days} days ago`;
    }
    return changed > lastWrite
      ? `its task tree changed less than ${days} days ago`
      : `its branch or folder was written less than ${days} days ago`;
  };
}

/** The outcome of one commit from what was read, saying why when it could not be. */
export function outcomeOf(
  read: TipRead | undefined,
  remote: RemoteFacts,
  fetch: boolean,
  defaultMissing: boolean,
): Outcome {
  if (!read || "unknown" in read) {
    const why = read?.unknown ?? "the commit could not be read";
    return {
      action: "keep",
      reason: defaultMissing && !fetch ? `${why}: a fetch is needed` : why,
    };
  }
  if (read.pr === "unknown" && !read.onDefault && !read.landed) {
    const { prs } = remote;
    const reason =
      "unknown" in prs
        ? `pull requests could not be listed: ${prs.unknown}`
        : !prs.complete
          ? "the pull request list was cut short, so it may have one"
          : fetch
            ? "a pull request head could not be read"
            : "a pull request head is not in this clone: a fetch is needed";
    return { action: "keep", reason };
  }
  return tipOutcome(read);
}

export const pushTarget = async (
  repo: string,
  remote: RemoteFacts,
  knownRepos: readonly string[],
): Promise<PushTarget> => ({
  isPrivate: remote.isPrivate,
  otherRepos: remote.isPrivate
    ? []
    : await unpublishedNames(
        repo,
        remote.defaultSha,
        otherRepoNames(repo, knownRepos, remote.url),
      ),
});

/**
 * The title and body of the sweep's PR for `sha`, or why they or the branch
 * name must not be published.
 */
export async function pullRequestFor(
  repo: string,
  remote: RemoteFacts,
  sha: string,
  name: InstanceName,
  knownRepos: readonly string[],
): Promise<{ title: string; body: string } | { keep: string }> {
  const commits = await git(repo, [
    "rev-list",
    "--count",
    `${remote.defaultSha}..${sha}`,
  ]);
  const subject = await git(repo, [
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
    // A loose branch has no thread.
    ...(!parseAgentBranch(name.branch) && { branch: name.branch }),
  });
  const unsafe = scanPublished(
    { ...name, title: text.title },
    await pushTarget(repo, remote, knownRepos),
  );
  return unsafe === null ? text : { keep: unsafe };
}

/** A push only goes ahead when nothing it publishes is secret. */
export async function scannedPush(
  repo: string,
  remote: RemoteFacts,
  tip: SweepTip,
  name: InstanceName,
  knownRepos: readonly string[],
): Promise<SweepTip> {
  const keep = (reason: string): SweepTip => ({
    sha: tip.sha,
    outcome: { action: "keep", reason },
  });
  try {
    const commits = await outgoingCommits(repo, remote, tip.sha);
    const target = await pushTarget(repo, remote, knownRepos);
    const why = scanOutgoing(commits, target) ?? scanPublished(name, target);
    if (why !== null) return keep(why);
    const branch = pushBranch(name.thread, tip.sha);
    return { ...tip, push: { branch, commits: commits.length } };
  } catch (error) {
    return keep(message(error));
  }
}

const PRECEDENCE: readonly Action[] = [
  "push-pr",
  "open-pr",
  "keep",
  "wait",
  "remove",
];

/** The item's action and reason from its commits and what keeps its folder. */
function summarize(found: Found, tips: readonly SweepTip[]) {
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

async function planRepo(
  deps: SweepDeps,
  repo: LocalRepo,
  root: string,
  folderRepo: ReadonlyMap<string, string>,
  knownRepos: readonly string[],
  holdOf: ReturnType<typeof holds>,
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

  const hunted = remote ? huntCheck(deps.store, repo, remote) : null;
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

/**
 * Says why a push of a commit must wait because it would publish a held item's
 * commit too; undefined when it would not. Only held items are waited for, so
 * no two items wait for each other.
 */
async function heldCommits(
  dir: string,
  remote: RemoteFacts,
  items: readonly SweepItem[],
  own: readonly Branch[],
): Promise<(sha: string) => string | undefined> {
  const held = items.filter((item) => item.held !== null);
  const pushes = items.some((item) =>
    item.tips.some((t) => t.outcome.action === "push-pr"),
  );
  if (held.length === 0 || !pushes) return () => undefined;
  const publishedBy = await unpublishedCommits(
    dir,
    remote,
    items.flatMap((item) => item.tips.map((t) => t.sha)),
    own,
  );
  const holders = new Map<string, SweepItem>();
  for (const item of held) {
    for (const { sha } of item.tips) {
      for (const commit of publishedBy(sha)) holders.set(commit, item);
    }
  }
  return (sha) => {
    for (const commit of publishedBy(sha)) {
      const item = holders.get(commit);
      if (item) {
        return `holds commit ${commit.slice(0, 7)} of ${item.folder}, which is held: ${item.held}`;
      }
    }
    return undefined;
  };
}

/**
 * One pull request per commit, none for a commit another item holds back, and
 * at most five open sweep pull requests in a repo. A commit that was tried and
 * got no PR takes a slot after those not yet tried, the longest ago first, so
 * that one that keeps failing blocks none for ever.
 */
function oneRequestPerCommit(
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
function sayWhyHolderStays(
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
  deps: Pick<SweepDeps, "store" | "specs" | "worktreesDir" | "signal">,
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
      ...deps.store.tasks.list({ limit: ALL }).map((task) => task.workspace),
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
  const holdOf = holds(deps.store, now);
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
