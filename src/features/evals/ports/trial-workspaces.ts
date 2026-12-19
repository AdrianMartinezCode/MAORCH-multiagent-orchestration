// The clean workspace of one trial (ADR 0162 §2, §4): the runner asks for one
// before each trial and hands it back after.
import type { CaseWorkspace } from "../domain/case.ts";

export type TrialWorkspace = {
  /** The repo's top: what the task is given as its `workspace`. */
  path: string;
  source: CaseWorkspace;
};

export type TrialWorkspaces = {
  /**
   * A fresh git repo for the trial `key` (`<run>/<case>-<trial>`): a copy of a
   * fixture with one commit, or a worktree of `repo` at `ref`. Throws when it
   * cannot be made.
   */
  create(source: CaseWorkspace, key: string): TrialWorkspace;
  /**
   * After the trial. A passed trial's workspace is removed. A failed trial's is
   * kept, and its path is what the runner records.
   */
  cleanup(
    workspace: TrialWorkspace,
    outcome: "passed" | "failed",
  ): { removed: boolean; path: string };
};
