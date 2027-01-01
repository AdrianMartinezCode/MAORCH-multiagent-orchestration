// The `TaskBranchReader` port over the git on this machine.
import { execFileSync } from "node:child_process";
import type { AgentId } from "../../../core/agent/domain/model/agent-id.ts";
import type { AgentSpec } from "../../../core/agent/domain/model/agent-spec.ts";
import type { Task } from "../../../core/task/domain/model/task.ts";
import type { TaskBranch } from "../../../core/task/domain/model/task-notice.ts";
import { workspaceOf } from "../../../core/task/domain/model/task-workspace.ts";
import type { TaskBranchReader } from "../../../core/task/ports/out/task-branch.reader.ts";
import {
  turnWorktree,
  worktreeName,
} from "../../../core/worktree/domain/model/instance-name.ts";
import { isToolless } from "../../../features/context.ts";

/** How many commits a failure lists. */
const LISTED = 10;

/** A git that hangs must not hold up the task's failure. */
const TIMEOUT_MS = 5_000;

const read = (cwd: string, args: string[]) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    timeout: TIMEOUT_MS,
  }).trim();

/**
 * The branch of the agent's worktree for the task. Its base is what the repo
 * the worktree came from has checked out.
 */
export class GitTaskBranchReader implements TaskBranchReader {
  constructor(private readonly specOf: (agent: AgentId) => AgentSpec | null) {}

  unmerged(task: Task): TaskBranch | null {
    try {
      const spec = this.specOf(task.agent);
      if (!spec) return null;
      const ws = workspaceOf(task, spec);
      const worktree = turnWorktree(spec, isToolless(spec), ws, task.thread);
      if (!ws || !worktree) return null;
      const { branch } = worktreeName(spec.id, worktree.thread);
      const range = `HEAD..refs/heads/${branch}`;
      const total = Number(read(ws.repo, ["rev-list", "--count", range]));
      if (total === 0) return null;
      const log = read(ws.repo, [
        "log",
        `--max-count=${LISTED}`,
        "--no-show-signature",
        "--format=%h %s",
        range,
      ]);
      return { branch, commits: log.split("\n"), total };
    } catch {
      // No such branch, no repo, a git that hung: the task fails without it.
      return null;
    }
  }
}
