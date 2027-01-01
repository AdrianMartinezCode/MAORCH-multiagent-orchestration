// Where a Claude agent's turn runs: the worktree of the repo its task names
// (ADR 0073), else of its default workspace (ADR 0024, 0051).

import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import { workspaceOf } from "../../../core/task/domain/model/task-workspace.ts";
import type { TaskRepository } from "../../../core/task/ports/out/task.repository.ts";
import { turnWorktree } from "../../../core/worktree/domain/model/instance-name.ts";
import { isToolless } from "../../../features/context.ts";
import { ensureWorktree, git } from "../git/worktree.ts";

/** The folder an agent with no worktree runs in when it has no repo. */
const NO_REPO = ".no-repo";

/** An empty repo, so git run there never walks up into the repo around it. */
function noRepoDir(worktreesDir: string): string {
  const path = resolve(join(worktreesDir, NO_REPO));
  if (!existsSync(join(path, ".git"))) {
    mkdirSync(path, { recursive: true });
    git(path, ["init", "--quiet"]);
  }
  return path;
}

function isRepo(path: string): boolean {
  try {
    git(path, ["rev-parse", "--git-dir"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * The worktree the turn runs in, created on first use. A task's own folder
 * always gets a worktree per thread; otherwise only instantiated agents do.
 * An agent with `worktree: false` gets none: it runs in the repo itself, or in
 * an empty one when it has no repo, so a missing repo does not fail its task.
 * A toolless agent has nothing to do in a repo: it always runs in the empty one.
 */
export function turnWorkdir(
  tasks: Pick<TaskRepository, "ofThread">,
  spec: AgentSpec,
  thread: string,
  worktreesDir: string,
): string {
  const toolless = isToolless(spec);
  const ws = workspaceOf(tasks.ofThread(thread), spec);
  const worktree = turnWorktree(spec, toolless, ws, thread);
  if (!worktree) {
    return !toolless && ws && isRepo(ws.repo)
      ? ws.repo
      : noRepoDir(worktreesDir);
  }
  if (!ws) {
    throw new Error(
      `agent '${spec.id}' has no default workspace; hand it a task that names one`,
    );
  }
  return ensureWorktree(spec.id, ws.repo, worktreesDir, worktree.thread);
}
