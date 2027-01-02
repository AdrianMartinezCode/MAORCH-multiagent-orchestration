import { existsSync } from "node:fs";
import { join } from "node:path";
import { worktreeName } from "../../../../../core/worktree/domain/model/instance-name.ts";
import type { TrialWorkspaceGateway } from "../../../ports/out/trial-workspace.gateway.ts";
import { GitWorkspaces } from "./workspaces.ts";

/** The worktree of a task's agent and thread under `worktreesDir`, if it was made. */
export function trialWorkdir(
  worktreesDir: string,
  task: { agent: string; thread: string },
): string | null {
  const path = join(worktreesDir, worktreeName(task.agent, task.thread).folder);
  return existsSync(join(path, ".git")) ? path : null;
}

export class GitTrialWorkspaceGateway
  extends GitWorkspaces
  implements TrialWorkspaceGateway
{
  constructor(
    root: string,
    fixturesDir: string,
    private readonly worktreesDir: string,
  ) {
    super(root, fixturesDir);
  }

  workdirOf(task: { agent: string; thread: string }): string | null {
    return trialWorkdir(this.worktreesDir, task);
  }
}
