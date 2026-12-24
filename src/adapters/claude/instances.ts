import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import type { InstanceInfo } from "../../contract/views.ts";
import { workspaceOf } from "../../core/app/task-workspace.ts";
import { corePluginRoot } from "../../core/domain/plugin-root.ts";
import { taskIdOf } from "../../core/domain/task.ts";
import type { AgentId, AgentSpec } from "../../core/domain/types.ts";
import type { Definitions } from "../../ports/definitions.ts";
import type { Repositories } from "../../ports/store/store.ts";
import type { ThreadQueries } from "../../ports/store/thread.ts";
import { git, instanceWorktrees } from "../git/worktree.ts";

/** `data/worktrees` next to the agents folder, as the runner uses it. */
export const defaultWorktreesDir = (agentsDir: string) =>
  join(corePluginRoot(agentsDir).serverRoot, "data", "worktrees");

export type { InstanceInfo };

/** Whether the thread's task is failed and has a `run.timeout` or `run.stalled` event. */
function keptAfterTimeout(
  store: Pick<Repositories, "tasks">,
  thread: string,
): boolean {
  const id = taskIdOf(thread);
  const task = id ? store.tasks.get(id) : null;
  return (
    task?.state === "failed" &&
    (store.tasks.eventsOfType(task.id, "run.timeout").length > 0 ||
      store.tasks.eventsOfType(task.id, "run.stalled").length > 0)
  );
}

const tryGit = (cwd: string, args: string[]): string | null => {
  try {
    return git(cwd, args);
  } catch {
    return null;
  }
};

/** At most this many git child processes run at once: the server shares the machine with running agents. */
const GIT_PARALLEL = 4;
let gitRunning = 0;
const gitWaiting: (() => void)[] = [];

/** `git` as a child process, never blocking the event loop; null where `tryGit` gives null. */
async function tryGitAsync(
  cwd: string,
  args: string[],
): Promise<string | null> {
  // A finished process hands its place straight to the next one waiting.
  if (gitRunning >= GIT_PARALLEL) {
    await new Promise<void>((go) => gitWaiting.push(go));
  } else {
    gitRunning++;
  }
  try {
    return await new Promise<string | null>((done) => {
      execFile("git", args, { cwd, encoding: "utf8" }, (err, out) =>
        done(err ? null : out.trim()),
      );
    });
  } finally {
    const next = gitWaiting.shift();
    if (next) next();
    else gitRunning--;
  }
}

type ListDeps = {
  store: Pick<Repositories, "tasks"> & Pick<ThreadQueries, "threadMessages">;
  /** Core's agents and each plugin's (ADR 0154). */
  definitions: Definitions;
  worktreesDir: string;
  /** Only this agent's instances. */
  agent?: AgentId;
};

type Worktree = ReturnType<typeof instanceWorktrees>[number];

/** The worktrees to list, each with its repo; no git yet. */
function planInstances(deps: ListDeps) {
  // A broken agent.md is left out: its instances show with an unknown workspace.
  const specs = new Map<string, AgentSpec>(
    deps.definitions.specs().map((spec) => [spec.id, spec]),
  );
  const all = instanceWorktrees(deps.worktreesDir);
  const chosen = deps.agent ? all.filter((w) => w.agent === deps.agent) : all;
  return chosen.map((w) => {
    // The task's repo when it named one (ADR 0073), else the agent's default.
    const spec = specs.get(w.agent);
    const workspace = spec
      ? (workspaceOf(deps.store, spec, w.thread)?.repo ?? null)
      : null;
    return { w, workspace, hasPath: existsSync(w.path) };
  });
}

function instanceInfo(
  deps: ListDeps,
  w: Worktree,
  workspace: string | null,
  ahead: string | null,
  status: string | null,
): InstanceInfo {
  const mine = deps.store
    .threadMessages(w.thread)
    .filter((m) => m.to === w.agent);
  return {
    ...w,
    folder: relative(deps.worktreesDir, w.path),
    ahead: ahead === null ? null : Number(ahead),
    // A worktree git cannot read counts as dirty: never prune it blind.
    dirty: status === null || status !== "",
    pending: mine.filter((m) => m.status === "queued" || m.status === "claimed")
      .length,
    running: mine.some((m) => m.status === "claimed"),
    workspace,
    kept: keptAfterTimeout(deps.store, w.thread),
  };
}

const aheadArgs = (w: Worktree) => ["rev-list", "--count", `HEAD..${w.branch}`];
const STATUS = ["status", "--porcelain"];

/** Every instance worktree, with what it holds and whether its thread has work. */
export function listInstances(deps: ListDeps): InstanceInfo[] {
  return planInstances(deps).map(({ w, workspace, hasPath }) =>
    instanceInfo(
      deps,
      w,
      workspace,
      workspace === null ? null : tryGit(workspace, aheadArgs(w)),
      hasPath ? tryGit(w.path, STATUS) : "",
    ),
  );
}

const HEADS = "refs/heads/";
/** Branches asked in one `for-each-ref`, to keep the command line short. */
const REFS_PER_CALL = 200;

/**
 * How many commits each branch has that the repo's HEAD lacks, from one
 * `for-each-ref` per 200 branches instead of one `rev-list` each. A branch
 * that does not exist is absent from the map; null when git cannot answer
 * (older than 2.41, or no HEAD), for the per-worktree call to take over.
 */
async function aheadOfBranches(
  repo: string,
  branches: string[],
): Promise<Map<string, string> | null> {
  const found = new Map<string, string>();
  for (let i = 0; i < branches.length; i += REFS_PER_CALL) {
    const out = await tryGitAsync(repo, [
      "for-each-ref",
      "--format=%(refname)%09%(ahead-behind:HEAD)",
      ...branches.slice(i, i + REFS_PER_CALL).map((b) => `${HEADS}${b}`),
    ]);
    if (out === null) return null;
    for (const line of out.split("\n")) {
      const [ref, counts] = line.split("\t");
      const ahead = counts?.split(" ")[0];
      if (ref?.startsWith(HEADS) && ahead) {
        found.set(ref.slice(HEADS.length), ahead);
      }
    }
  }
  return found;
}

/**
 * `listInstances` with its git commands run as child processes, at most four
 * at a time, so a server request does not block every other one while an
 * agent's hundreds of worktrees are read; the same list in the same order.
 * The commits ahead come from one `for-each-ref` per repo; `git status` is
 * still one process per worktree.
 */
export async function listInstancesAsync(
  deps: ListDeps,
): Promise<InstanceInfo[]> {
  const plan = planInstances(deps);
  const branchesOf = new Map<string, string[]>();
  for (const { w, workspace } of plan) {
    if (workspace !== null) {
      branchesOf.set(workspace, [
        ...(branchesOf.get(workspace) ?? []),
        w.branch,
      ]);
    }
  }
  const aheadOf = new Map(
    [...branchesOf].map(([repo, branches]) => [
      repo,
      aheadOfBranches(repo, branches),
    ]),
  );
  return Promise.all(
    plan.map(async ({ w, workspace, hasPath }) => {
      const ahead = async () => {
        if (workspace === null) return null;
        const known = await aheadOf.get(workspace);
        if (known) return known.get(w.branch) ?? null;
        return tryGitAsync(workspace, aheadArgs(w));
      };
      const [aheadCount, status] = await Promise.all([
        ahead(),
        hasPath ? tryGitAsync(w.path, STATUS) : "",
      ]);
      return instanceInfo(deps, w, workspace, aheadCount, status);
    }),
  );
}

/** Safe to remove: no work waiting, nothing uncommitted, no commits to lose, not kept. */
export const prunable = (i: InstanceInfo) =>
  i.workspace !== null &&
  i.pending === 0 &&
  !i.dirty &&
  i.ahead === 0 &&
  !i.kept;

/** Removes an instance's worktree and its branch (which holds nothing new). */
export function removeInstance(i: InstanceInfo): void {
  if (!prunable(i) || i.workspace === null) {
    throw new Error(`instance ${i.folder} is not safe to remove`);
  }
  git(i.workspace, ["worktree", "remove", i.path]);
  git(i.workspace, ["branch", "-d", i.branch]);
}
