// The folders the trials of a run work in (ADR 0162 §4).
import type { Workspace } from "../../domain/model/case.ts";

/** A trial's own repo: a fresh one-commit repo from a fixture, or a worktree of a repo at a ref. */
export type TrialWorkspace = {
  /** The repo top the trial's task works in. */
  path: string;
  /** The commit the trial starts at: what a diff is read against. */
  baseSha: string;
  /** The repo a `repo:` workspace is a worktree of. */
  source?: string;
};

export interface TrialWorkspaceGateway {
  /** A fresh workspace for one trial; throws with the reason when it cannot be made. */
  create(req: {
    runId: string;
    caseId: string;
    trial: number;
    workspace: Workspace;
  }): Promise<TrialWorkspace>;
  /**
   * Removes the workspace and the worktree the task's agent made in it
   * (`taskWorkdir`, none when it never ran). Never throws.
   */
  cleanup(ws: TrialWorkspace, taskWorkdir: string | null): Promise<void>;
  /** The worktree the task's agent worked in, or null when it never ran. */
  workdirOf(task: { agent: string; thread: string }): string | null;
}
