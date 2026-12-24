import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { availableParallelism } from "node:os";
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

/** `git` without blocking the event loop; null where `tryGit` gives null. */
const tryGitAsync = (cwd: string, args: string[]): Promise<string | null> =>
  new Promise((done) => {
    execFile("git", args, { cwd, encoding: "utf8" }, (err, out) =>
      done(err ? null : out.trim()),
    );
  });

type ListDeps = {
  store: Pick<Repositories, "tasks"> & Pick<ThreadQueries, "threadMessages">;
  /** Core's agents and each plugin's (ADR 0154). */
  definitions: Definitions;
  worktreesDir: string;
  /** Only this agent's instances. */
  agent?: AgentId;
};

type Worktree = ReturnType<typeof instanceWorktrees>[number];

/** The worktrees to list, each with its repo; the git commands it needs. */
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

/**
 * `listInstances` with its git commands run as child processes a few at a
 * time, so a server request does not block every other one while an agent's
 * hundreds of worktrees are read; same result, in the same order.
 */
export async function listInstancesAsync(
  deps: ListDeps,
  parallel = availableParallelism(),
): Promise<InstanceInfo[]> {
  const plan = planInstances(deps);
  const out: InstanceInfo[] = new Array(plan.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < plan.length; i = next++) {
      const { w, workspace, hasPath } = plan[i] as (typeof plan)[number];
      const [ahead, status] = await Promise.all([
        workspace === null ? null : tryGitAsync(workspace, aheadArgs(w)),
        hasPath ? tryGitAsync(w.path, STATUS) : "",
      ]);
      out[i] = instanceInfo(deps, w, workspace, ahead, status);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
  return out;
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
